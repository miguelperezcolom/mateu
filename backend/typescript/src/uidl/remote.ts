// Server-side resolution of micro frontends: the extension points (EXPERIMENTAL).
//
// A `MicroFrontend({ resolve: "SERVER" })` — and every content slot — is resolved by the HOST while
// it builds the response: it asks the remote on the user's behalf, in parallel with the others,
// within the view's time budget, and embeds what arrives in time; what does not goes out as a plain
// (client-resolved) micro frontend, or as its fallback for a content slot. These are the pieces an
// application may replace or add to — the TypeScript analogues of `io.mateu.uidl.remote.*` and
// Python's `mateu_ui.uidl.remote` (see docs/specs/microfrontend-server-resolution.md).
//
// Discovery follows the port's idiom: a subclass of RemoteCatalogSupplier, RemoteIdentityStrategy
// or MicroFrontendResolutionListener among the registered classes is built with no arguments and
// used; one of RemoteRegistry, FragmentCacheStore or CorrelationIdProvider replaces Mateu's own.
// The `MateuHttp` / `createSyncHandler` options win over what is discovered.
import { classMarker, marker } from "./meta.js";
import type { RequestContext } from "../core/request.js";

/**
 * Another Mateu backend this host may call on the user's behalf, registered explicitly: a
 * server-resolved micro frontend only asks a url under one of these, so a UI definition can never
 * make the host call anywhere else.
 *
 * - `id` — a stable name (`content`, `orders`); a content slot names its remote by id.
 * - `baseUrl` — absolute http(s) base url of the remote Mateu app, or a path on this same server
 *   (`/_content-hub`, called at the host's own base url).
 * - `timeoutMs` — how long the host waits for a fragment of it when the micro frontend declares
 *   none; undefined = the global default.
 * - `identity` — the name of the RemoteIdentityStrategy it is called with; undefined =
 *   `forward-authorization`.
 */
export interface RemoteDescriptor {
  id: string;
  baseUrl: string;
  timeoutMs?: number | null;
  identity?: string | null;
}

/** Contributes registered remotes; the `remotes` option wins over a supplied one with the same id. */
export abstract class RemoteCatalogSupplier {
  abstract remotes(): RemoteDescriptor[];
}

/** The remotes the host may call. Mateu's own merges the suppliers and the `remotes` option. */
export abstract class RemoteRegistry {
  abstract byId(id: string | null | undefined): RemoteDescriptor | undefined;
  abstract forUrl(url: string | null | undefined): RemoteDescriptor | undefined;
}

/**
 * How the host calls a remote on the user's behalf: the headers that carry the caller's identity.
 * Mateu ships `none` (anonymous) and `forward-authorization` (the request's own `Authorization`,
 * sent only to registered remotes, the default). A token exchange is the application's: subclass
 * this with your own `name()` (Mateu never ships an OAuth client). It may be async.
 */
export abstract class RemoteIdentityStrategy {
  static readonly NONE = "none";
  static readonly FORWARD_AUTHORIZATION = "forward-authorization";
  abstract name(): string;
  abstract headers(remote: RemoteDescriptor, request: RequestContext | undefined): Record<string, string> | Promise<Record<string, string>>;
}

/** The correlation id sent to every remote called for a request (`X-Mateu-Correlation-Id`). */
export abstract class CorrelationIdProvider {
  abstract correlationId(request: RequestContext | undefined): string;
}

/** Where the host keeps the fragments remotes declared cacheable (opaque strings both ways). */
export abstract class FragmentCacheStore {
  abstract get(key: string): string | undefined;
  abstract put(key: string, value: string, ttlSeconds: number): void;
}

/** `none` (never cached), `shared`, `user` (one per caller) or `key` (one per opaque key). */
export type FragmentVaryBy = "none" | "shared" | "user" | "key";

/** What a REMOTE declares about caching the fragment it answers with — the host only obeys. */
export interface FragmentCachePolicy {
  maxAgeSeconds: number;
  varyBy?: FragmentVaryBy;
  key?: string | null;
}

export const FragmentCachePolicies = {
  none: (): FragmentCachePolicy => ({ maxAgeSeconds: 0, varyBy: "none" }),
  shared: (maxAgeSeconds: number): FragmentCachePolicy => ({ maxAgeSeconds, varyBy: "shared" }),
  perUser: (maxAgeSeconds: number): FragmentCachePolicy => ({ maxAgeSeconds, varyBy: "user" }),
  byKey: (key: string, maxAgeSeconds: number): FragmentCachePolicy => ({ maxAgeSeconds, varyBy: "key", key }),
};

/**
 * Implemented by a view other hosts embed to say whether they may cache it — the dynamic twin of
 * {@link cacheableFragment}, and it wins over it.
 */
export interface FragmentCachePolicySupplier {
  fragmentCachePolicy(request: RequestContext | undefined): FragmentCachePolicy | null | undefined;
}

/**
 * Class-level: a view other hosts embed (resolving it in their server) may be cached by them for
 * `maxAgeSeconds`, varying by `varyBy` (`shared`, `user` or `none`; a per-caller key needs
 * `fragmentCachePolicy`). Java's `@CacheableFragment`.
 */
export const cacheableFragment = (maxAgeSeconds: number, varyBy: "shared" | "user" | "none" = "user") =>
  marker({ cacheableFragment: { maxAgeSeconds, varyBy } satisfies FragmentCachePolicy });

/** What came of one server-resolved micro frontend. */
export type ResolutionOutcome = "EMBEDDED" | "FROM_CACHE" | "TIMEOUT" | "ERROR" | "EMPTY";

/** What happened to one micro frontend the host tried to resolve. `degradedTo` = client | fallback | nothing. */
export interface MicroFrontendResolutionEvent {
  remoteId?: string;
  url?: string;
  slotKey?: string;
  durationMillis: number;
  outcome: ResolutionOutcome;
  degradedTo?: "client" | "fallback" | "nothing";
  correlationId?: string;
  error?: string;
}

/** Hears every micro frontend the host resolves (or fails to) — to feed metrics or traces. */
export abstract class MicroFrontendResolutionListener {
  abstract onResolution(event: MicroFrontendResolutionEvent): void;
}

/** The cache policy a view declares: `fragmentCachePolicy(request)` > `@cacheableFragment`. */
export function policyOf(candidate: unknown, request: RequestContext | undefined): FragmentCachePolicy | undefined {
  if (candidate === null || candidate === undefined) return undefined;
  if (typeof candidate === "object") {
    const method = (candidate as Partial<FragmentCachePolicySupplier>).fragmentCachePolicy;
    if (typeof method === "function") return method.call(candidate, request) ?? undefined;
    return classMarker<FragmentCachePolicy>((candidate as object).constructor, "cacheableFragment");
  }
  if (typeof candidate === "function") return classMarker<FragmentCachePolicy>(candidate, "cacheableFragment");
  return undefined;
}
