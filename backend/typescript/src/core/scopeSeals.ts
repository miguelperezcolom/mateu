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
// Which fields are context ("context names"): for a `@subresource`, the list's own fields it could
// fill — named like a field of the host page, like a path parameter of the route table, or bound by its
// `context`; for a list a page HOLDS in a field, every simple field of its own, for the page may seed
// any. They are read from the declarations (the registered classes and every class they lead to: nested
// sections, the records and forms of their cruds) AND from what the pages of this process sealed: a page
// the declarations do not lead to is known from the moment it is drawn. With a seal, what it carries is
// enforced whatever is known.
//
// What the route itself names (a crud under `customers/:customerId/orders`) is the URL: the application
// checks it like any URL.
import { hide, readableState, unreadable } from "./fieldAccess.js";
import type { Json } from "../dtos/build.js";
import { classMarker } from "../uidl/meta.js";
import { MateuForbiddenException } from "../uidl/messages.js";
import { camelCase } from "./naming.js";
import { trimSlashes } from "./paths.js";
import { viewFields } from "./reflection.js";
import { normalizeRoute, typeName, type MateuRegistry } from "./registry.js";
import { currentRequest, type RunActionRq } from "./request.js";
import { chainParams, requestRoute } from "./routedTabs.js";
import { crudElementType, listingTypes } from "../uidl/crud.js";
import { isEditableView } from "../uidl/editableViews.js";
import { EMBEDDED_MARKER, fieldClass, isOrchestrator, markerOf } from "./subresources.js";
import { noParent as whyNoParent, vouched, type NoParent } from "./pageScope.js";
import { HIDDEN, Uploads } from "./uploads.js";

/** The route marker (and state key) the seal travels under. */
export const SEAL_MARKER = "_seal";
const SUBRESOURCE_PREFIX = "_subresource/";
/** The origin of a PAGE's own seal (`pageScope`): it opens no list. */
export const PAGE_ORIGIN = "_page:";

// one per process when the host gives no uploads: the MATEU_UPLOADS_SECRET, else a random one
let fallback: Uploads | undefined;
export const sealerOf = (uploads: Uploads | undefined): Uploads => uploads ?? (fallback ??= new Uploads());

const namesCache = new WeakMap<object, Map<Function, Set<string>>>();
const NO_REGISTRY = {};

/** The context names the pages this process drew showed, whatever the declarations say. */
const drawn = new WeakMap<Function, Set<string>>();

/** The own fields a page can seed (`seedState`'s rule, read from the declarations: a field that holds
 *  an object is no context). */
export function simpleOwnFields(cls: Function): Set<string> {
  if (!isOrchestrator(cls)) return new Set();
  return new Set(viewFields(cls).filter((f) => !f.name.startsWith("_") && !fieldClass(f)).map((f) => f.name));
}

/** What a page that HOLDS `cls` makes context of it: any field it can seed. Not for an editable view:
 *  on a page of its own its fields are that page's context, which its state carries; inside a page the
 *  seal says them all the same. */
const seedable = (cls: Function): Set<string> => (isEditableView(cls) ? new Set() : simpleOwnFields(cls));

/** Where a page embeds a list: `BookingPage.guests` (its `_subresource` route's names). */
export function originOf(host: Function, fieldName: string): string {
  return `${host.name}.${camelCase(fieldName)}`;
}

/** `subresource`: the page gives the list its context; else the page holds it, and may have seeded any
 *  of its fields. */
export function issue(uploads: Uploads | undefined, island: Function, origin: string, scope: Json, subresource: boolean, host: object, hidden: string[] = []): string | undefined {
  // whatever filled a page that did not come through `pageScope` may have been the request: no seal, and
  // the list answers 403
  if (!vouched(host)) return undefined;
  // a list: an editable view saved with its host is saved with a new one too
  const why = !isEditableView(island) && simpleOwnFields(island).size ? whyNoParent(host, island, scope) : undefined;
  if (why) scope = { ...scope, [UNBORN]: why };

  const known = drawn.get(island) ?? new Set<string>();
  drawn.set(island, known);
  for (const n of subresource ? [...simpleOwnFields(island)].filter((n) => n in scope) : seedable(island)) known.add(n);
  return sealerOf(uploads).issueSeal(typeName(island), origin, scope, currentRequest().identity, undefined, [...unreadable(island), ...hidden]);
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
  // and what they lead to: what their fields nest, the records and forms of their cruds
  for (const cls of out) {
    let fields;
    try {
      fields = viewFields(cls);
    } catch {
      fields = undefined;
    }
    const listing = listingTypes(cls);
    const next = [crudElementType(cls), listing?.row, listing?.options.filters, ...(fields ?? []).map(fieldClass)];
    for (const t of next) if (typeof t === "function") out.add(t); // visited in turn: a Set iterates what is added to it
  }
  return [...out];
}

/** The names of `cls`'s fields a page that embeds it could fix. */
export function contextNames(cls: Function): Set<string> {
  return new Set([...declaredNames(cls), ...(drawn.get(cls) ?? [])]);
}

function declaredNames(cls: Function): Set<string> {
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
      if (!embedded || !(cls === embedded || cls.prototype instanceof embedded)) continue;
      if (!marker) {
        // a page that HOLDS the list seeds its fields: any of them
        if (isOrchestrator(embedded)) for (const n of seedable(cls)) names.add(n);
        continue;
      }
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

/** The seals a request carries: its state's, its route's, its host's route's. */
function tokensOf(rq: RunActionRq): string[] {
  const fromState = rq.componentState?.[SEAL_MARKER];
  return [typeof fromState === "string" ? fromState : undefined, queryValue(rq.route, SEAL_MARKER), queryValue(requestRoute(), SEAL_MARKER)].filter((t): t is string => !!t);
}

/** The seal a request carries. */
export function tokenOf(rq: RunActionRq): string | undefined {
  return tokensOf(rq)[0];
}

/** What a seal says of a list with no parent, and why (`pageScope.noParent`). */
const UNBORN = "_unborn";

/** Why the list has no parent, when the page that embeds it sealed that it has none. */
export function noParent(uploads: Uploads | undefined, cls: Function, rq: RunActionRq): NoParent | undefined {
  const seals = tokensOf(rq).map((t) => sealerOf(uploads).openSeal(t, currentRequest().identity));
  return seals.find((s) => s && s.islandType === typeName(cls) && !s.origin.startsWith(PAGE_ORIGIN))?.scope[UNBORN] as NoParent | undefined;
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
 *  request may not reach the list as it asks to. `island`: it is one whatever its markers say (one
 *  saved with its host). */
export function fixedScope(uploads: Uploads | undefined, cls: Function, rq: RunActionRq, island = false): Json | undefined {
  const names = contextNames(cls);
  const own = simpleOwnFields(cls);
  const tokens = tokensOf(rq);
  const embedded = island || isIsland(rq);
  if (!names.size && !(own.size && (tokens.length || embedded))) return undefined;
  const origin = subresourceOrigin(rq);
  for (const token of tokens) {
    const seal = sealerOf(uploads).openSeal(token, currentRequest().identity);
    if (!seal || seal.islandType !== typeName(cls) || (origin !== undefined && seal.origin !== origin) || seal.origin.startsWith(PAGE_ORIGIN)) continue;
    // its parent is not stored yet: whoever answers must have answered before asking the store
    if (seal.scope[UNBORN] && rq.actionId) throw new MateuForbiddenException(`Forbidden: ${typeName(cls)}: it has no parent`);
    // the page took these from something the caller may not read: nothing that is drawn says them
    hide(cls, seal.scope[HIDDEN] as string[] | undefined);
    // whatever is known of the pages that embed it: what the seal says is fixed, is
    const fixed = new Set([...names, ...Object.keys(seal.scope).filter((n) => own.has(n))]);
    return Object.fromEntries([...fixed].map((n) => [n, seal.scope[n] ?? null]));
  }
  if (!names.size && !embedded) return undefined; // nothing any page fixes: another view's seal says nothing
  if (embedded || !hasOwnRoute(cls)) {
    throw new MateuForbiddenException(`Forbidden: ${typeName(cls)} ${tokens.length ? "with a seal that is not its own" : "without the seal of its page"}`);
  }
  // on a page of its own: what the route itself names (`customers/:customerId/orders`), else nothing
  const given = { ...(currentRequest().binding?.address ?? {}), ...chainParams() };
  return Object.fromEntries([...names].map((n) => [n, given[n] ?? null]));
}

/** `state` as the list may be hydrated from it: its context fields take what `fixed` says, never what
 *  the request does — so nothing it runs once bound sees another parent. */
export function trustedState(state: Json | null | undefined, fixed: Json | undefined): Json {
  return { ...Object.fromEntries(Object.entries(state ?? {}).filter(([k]) => !fixed || !(k in fixed))), ...sealed(fixed) };
}

/** Sets the context fields to `fixed`; an unsealed null leaves what the route set (`keep`). */
export function apply(instance: object, fixed: Json, keep: Json = {}): void {
  const own = instance as Json;
  for (const [name, value] of Object.entries(fixed)) {
    if ((value === null || value === undefined) && name in keep) continue;
    own[name] = value ?? null;
  }
}

/** `scope` as the list's own pages may carry it: without what their reader may not see, which stays in
 *  the seal (a field of the list, or one its page took from a field of its own). */
export function readable(cls: Function, scope: Json): Json {
  return readableState(cls, scope);
}

/** The values a seal fixed (what the list's own pages carry), without the unset ones. */
export function sealed(fixed: Json | undefined): Json {
  return Object.fromEntries(Object.entries(fixed ?? {}).filter(([, v]) => v !== null && v !== undefined));
}
