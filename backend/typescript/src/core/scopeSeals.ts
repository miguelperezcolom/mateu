// What a page fixes for a list it embeds is SEALED by the server, never taken from the browser.
//
// A `@subresource` list is given its parent as context (`{bookingId: 7}`): the list's store reads it
// to know whose rows it lists, and whose a new row is. The list is a separate island and the browser
// sends that context back with each of its requests, so a request could name another parent. Now the
// page seals the context when it draws the list (`_seal`, in the island's route and its initial data:
// an HMAC with the upload tickets' secret over the list's type, where the page embeds it, the values
// and the caller, valid for a working day), and every request of the list is checked against it
// before the list is built:
//
// - a valid seal: the context fields take the sealed values, whatever the request says;
// - a missing, tampered, expired or foreign seal on a request of the island: refused (403), and the
//   list's store is never called;
// - the list on a page of its own (its menu route): its context fields are NOT taken from the
//   request; a list with no route of its own is reachable only through a sealed island.
//
// Which fields are context ("context names") is read from the declarations: the list's own fields a
// `@subresource` of it could fill — named like a field of the host page, like a path parameter of the
// route table, or bound by its `context`. What the route itself names (a crud under
// `customers/:customerId/orders`) is the URL: the application checks it like any URL.
import type { Json } from "../dtos/build.js";
import { classMarker } from "../uidl/meta.js";
import { MateuForbiddenException } from "../uidl/messages.js";
import { camelCase } from "./naming.js";
import { trimSlashes } from "./paths.js";
import { viewFields } from "./reflection.js";
import { normalizeRoute, typeName, type MateuRegistry } from "./registry.js";
import { currentRequest, type RunActionRq } from "./request.js";
import { requestRoute } from "./routedTabs.js";
import { EMBEDDED_MARKER, fieldClass, markerOf } from "./subresources.js";
import { Uploads } from "./uploads.js";

/** The route marker (and state key) the seal travels under. */
export const SEAL_MARKER = "_seal";
const SUBRESOURCE_PREFIX = "_subresource/";

// one per process when the host gives no uploads: the MATEU_UPLOADS_SECRET, else a random one
let fallback: Uploads | undefined;
const sealer = (uploads: Uploads | undefined): Uploads => uploads ?? (fallback ??= new Uploads());

const namesCache = new WeakMap<object, Map<Function, Set<string>>>();
const NO_REGISTRY = {};

/** Where a page embeds a list: `BookingPage.guests` (its `_subresource` route's names). */
export function originOf(host: Function, fieldName: string): string {
  return `${host.name}.${camelCase(fieldName)}`;
}

export function issue(uploads: Uploads | undefined, island: Function, origin: string, scope: Json): string {
  return sealer(uploads).issueSeal(typeName(island), origin, scope, currentRequest().identity);
}

/** What an island's page fixes: the state it starts with, but its own markers. */
export function scopeOfInitial(initial: Json): Json {
  return Object.fromEntries(Object.entries(initial).filter(([k, v]) => !k.startsWith("_") && v !== null && v !== undefined));
}

function hosts(registry: MateuRegistry | undefined): Function[] {
  const out = new Set<Function>(registry?.classes() ?? []);
  for (const entry of currentRequest().routing?.routes?.entries ?? []) {
    const t = entry.viewModel ? registry?.byTypeName(entry.viewModel) : undefined;
    if (t) out.add(t);
  }
  return [...out];
}

/** The names of `cls`'s fields a `@subresource` of it could fill as context. */
export function contextNames(cls: Function): Set<string> {
  const routing = currentRequest().routing;
  const key = routing?.registry ?? NO_REGISTRY;
  let byType = namesCache.get(key);
  if (!byType) namesCache.set(key, (byType = new Map()));
  const known = byType.get(cls);
  if (known) return known;
  const own = new Set(viewFields(cls).map((f) => f.name));
  const params = new Set<string>();
  for (const entry of routing?.routes?.entries ?? [])
    for (const segment of entry.route.split("/")) if (segment.startsWith(":")) params.add(segment.slice(1));
  const names = new Set<string>();
  for (const host of hosts(routing?.registry)) {
    let fields;
    try {
      fields = viewFields(host);
    } catch {
      continue;
    }
    for (const f of fields) {
      const marker = markerOf(f);
      const embedded = fieldClass(f);
      if (!marker || !embedded || !(cls === embedded || cls.prototype instanceof embedded)) continue;
      const candidates = new Set<string>([...params, ...fields.filter((h) => h !== f).map((h) => h.name)]);
      for (const binding of marker.context ?? []) candidates.add(binding.split("=", 1)[0]!.trim());
      for (const n of own) if (candidates.has(n)) names.add(n);
    }
  }
  byType.set(cls, names);
  return names;
}

function queryValue(route: string | null | undefined, key: string): string | undefined {
  const at = (route ?? "").indexOf("?");
  if (at < 0) return undefined;
  const value = new URLSearchParams(route!.slice(at + 1)).get(key);
  return value ? value : undefined;
}

/** The seal a request carries: in its route, its host's route, or its state. */
export function tokenOf(rq: RunActionRq): string | undefined {
  const fromState = rq.componentState?.[SEAL_MARKER];
  return queryValue(rq.route, SEAL_MARKER) ?? queryValue(requestRoute(), SEAL_MARKER) ?? (typeof fromState === "string" && fromState ? fromState : undefined);
}

function subresourceOrigin(rq: RunActionRq): string | undefined {
  for (const route of [rq.route, requestRoute()]) {
    const path = normalizeRoute(trimSlashes((route ?? "").split("?")[0]!));
    if (!path.startsWith(SUBRESOURCE_PREFIX)) continue;
    const parts = path.split("/");
    if (parts.length >= 3) return `${parts[1]}.${parts[2]}`;
  }
  return undefined;
}

const isSet = (v: unknown): boolean => v === true || ["true", "1"].includes(String(v).toLowerCase());

function isIsland(rq: RunActionRq): boolean {
  return (
    (rq.route ?? "").includes(EMBEDDED_MARKER) ||
    isSet(rq.componentState?.[EMBEDDED_MARKER]) ||
    subresourceOrigin(rq) !== undefined ||
    (requestRoute() ?? "").includes(EMBEDDED_MARKER)
  );
}

function hasOwnRoute(cls: Function): boolean {
  if (classMarker<string>(cls, "ui") !== undefined) return true;
  const name = typeName(cls);
  return (currentRequest().routing?.routes?.entries ?? []).some((e) => e.viewModel === name);
}

/** The values `cls`'s context fields take for this request (name → value, null = left unset), or
 *  undefined when nothing of `cls` is context. Throws {@link MateuForbiddenException} when the
 *  request may not reach the list as it asks to. */
export function fixedScope(uploads: Uploads | undefined, cls: Function, rq: RunActionRq): Json | undefined {
  const names = contextNames(cls);
  if (!names.size) return undefined;
  const token = tokenOf(rq);
  if (token !== undefined) {
    const seal = sealer(uploads).openSeal(token, currentRequest().identity);
    const origin = subresourceOrigin(rq);
    if (!seal || seal.islandType !== typeName(cls) || (origin !== undefined && seal.origin !== origin))
      throw new MateuForbiddenException(`Forbidden: ${typeName(cls)} with a seal that is not its own`);
    return Object.fromEntries([...names].map((n) => [n, seal.scope[n] ?? null]));
  }
  if (isIsland(rq) || !hasOwnRoute(cls)) throw new MateuForbiddenException(`Forbidden: ${typeName(cls)} without the seal of its page`);
  return Object.fromEntries([...names].map((n) => [n, null]));
}

/** Sets the context fields to `fixed`; an unsealed null leaves what the route set (`keep`). */
export function apply(instance: object, fixed: Json, keep: Json = {}): void {
  const own = instance as Json;
  for (const [name, value] of Object.entries(fixed)) {
    if ((value === null || value === undefined) && name in keep) continue;
    own[name] = value ?? null;
  }
}

/** The values a seal fixed (what the list's own pages carry), without the unset ones. */
export function sealed(fixed: Json | undefined): Json {
  return Object.fromEntries(Object.entries(fixed ?? {}).filter(([, v]) => v !== null && v !== undefined));
}
