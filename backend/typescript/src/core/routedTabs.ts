// Routed tabs — a record master whose authored `children` are its tabs, and in-page tabs that are
// URLs (Java's RouteChains + RouteRegistry.chain/childrenOf/defaultChildOf, AppMenuBuilder
// .childRouteTabs, FormLayoutBuilder.routedTabKey and FeatureFlagGate; Python's routed_tabs).
//
// A child route (`customers/:customerId/orders`) is the content of its parent's slot: the parent —
// an app with no menu of its own, typically `@app({ variant: "TABS" })` — offers its children as its
// tabs, opens its default one when reached on its own, and a tab's own page does not repeat the
// tab's label as its title. A child's `show` names a feature flag: a tab whose flag is off leaves
// the bar, but its route keeps answering. Every helper answers "nothing" rather than throwing, so
// an app with no authored routes behaves as before.
import type { Json } from "../dtos/build.js";
import type { AccessGate } from "../uidl/decorators.js";
import { classMarker, ownMarker } from "../uidl/meta.js";
import type { FeatureFlags, RouteEntry } from "../uidl/routes.js";
import { camelCase, humanizeConstant } from "./naming.js";
import { trimSlashes, trimTrailingSlashes } from "./paths.js";
import { viewFields } from "./reflection.js";
import type { MateuRegistry } from "./registry.js";
import { currentRequest } from "./request.js";
import type { RouteRegistry } from "./yaml.js";

/** What the routed tabs read deep in the mapping, for the request being handled. */
export interface RoutingContext {
  /** The request route (the URL the browser shows). */
  route?: string | null;
  flags: FeatureFlags[];
  routes?: RouteRegistry;
  registry?: MateuRegistry;
}

function ctx(): RoutingContext {
  return currentRequest().routing ?? { flags: [] };
}

export function requestRoute(): string | null | undefined {
  return ctx().route;
}

function norm(path: string | null | undefined): string {
  return trimSlashes((path ?? "").split("?")[0]!);
}

/** A flag no FeatureFlags instance knows is ON (Java's FeatureFlagGate.isOn). */
export function isOn(flag: string): boolean {
  for (const supplier of ctx().flags) {
    let answer: boolean | null | undefined;
    try {
      answer = supplier.isEnabled(flag);
    } catch {
      continue;
    }
    if (answer !== null && answer !== undefined) return Boolean(answer);
  }
  return true;
}

/** A `show` condition — a flag name, optionally negated with `!`; blank means shown. */
export function shows(condition: string | null | undefined): boolean {
  if (!condition || !condition.trim()) return true;
  const trimmed = condition.trim();
  const negated = trimmed.startsWith("!");
  const flag = negated ? trimmed.slice(1).trim() : trimmed;
  return negated !== isOn(flag);
}

/** A child route seen from a concrete parent path: `relative` = `/orders`, `path` = its concrete path. */
export interface ChildRoute {
  entry: RouteEntry;
  relative: string;
  path: string;
}

const declaresPage = (e: RouteEntry) => (e.display ?? "").trim().toLowerCase() === "page";
const hasParent = (e: RouteEntry) => Boolean(e.parent && e.parent.trim());

/** The authored children of the route answering `concretePath`, in authored order. */
export function childrenOf(routes: RouteRegistry | undefined, concretePath: string | null | undefined): ChildRoute[] {
  if (!routes || concretePath === null || concretePath === undefined) return [];
  const normalized = norm(concretePath);
  const match = routes.match(normalized);
  if (!match) return [];
  const parentRoute = norm(match.entry.route);
  const out: ChildRoute[] = [];
  for (const entry of routes.entries) {
    if (!hasParent(entry) || norm(entry.parent) !== parentRoute) continue;
    const childRoute = norm(entry.route);
    let suffix = childRoute.slice(Math.min(parentRoute.length, childRoute.length));
    if (!suffix.startsWith("/")) suffix = "/" + suffix;
    out.push({ entry, relative: suffix, path: "/" + normalized + suffix });
  }
  return out;
}

/** `childrenOf` without the ones whose `show` flag is off or whose `access` the caller lacks. */
export function visibleChildrenOf(routes: RouteRegistry | undefined, concretePath: string | null | undefined, authorized?: (g: AccessGate | undefined) => boolean): ChildRoute[] {
  return childrenOf(routes, concretePath).filter((c) => !declaresPage(c.entry) && shows(c.entry.show) && (!authorized || !c.entry.access || authorized(c.entry.access)));
}

/** The default child among the visible ones: the one `defaultChild` names, else the first. */
export function defaultChildPath(routes: RouteRegistry | undefined, concretePath: string | null | undefined, authorized?: (g: AccessGate | undefined) => boolean): string | undefined {
  const children = visibleChildrenOf(routes, concretePath, authorized);
  if (!children.length) return undefined;
  const named = routes?.match(norm(concretePath))?.entry.defaultChild;
  if (named && named.trim()) {
    const wanted = "/" + norm(named);
    const child = children.find((c) => c.relative === wanted);
    if (child) return child.path;
  }
  return children[0]!.path;
}

/** The chain answering `path` (outermost first), each entry with its CONCRETE path; past a CHILD
 * route the path is that child's own (a crud's record): the leaf is the longest prefix answered. */
export function chainLinks(routes: RouteRegistry | undefined, path: string | null | undefined): [RouteEntry, string][] {
  if (!routes || path === null || path === undefined) return [];
  const normalized = norm(path);
  const segments = normalized ? normalized.split("/") : [];
  let leafPath: string | undefined = normalized;
  if (!routes.match(normalized)) {
    leafPath = undefined;
    for (let n = segments.length - 1; n > 0; n--) {
      const prefix = segments.slice(0, n).join("/");
      const match = routes.match(prefix);
      if (match) {
        if (!hasParent(match.entry)) return [];
        leafPath = prefix;
        break;
      }
    }
    if (leafPath === undefined) return [];
  }
  return routes.chain(leafPath).map((entry) => {
    const depth = norm(entry.route) ? norm(entry.route).split("/").length : 0;
    return [entry, "/" + segments.slice(0, depth).join("/")] as [RouteEntry, string];
  });
}

function staticTitleOf(registry: MateuRegistry | undefined, viewModel: string | undefined): string | undefined {
  const cls = registry?.byTypeName(viewModel);
  const title = cls ? classMarker<string>(cls, "title") : undefined;
  return title && title.trim() ? title : undefined;
}

/** The label of a child route offered as a tab: its view model's title, else its segment. */
export function tabLabel(registry: MateuRegistry | undefined, entry: RouteEntry, relative: string): string {
  const title = staticTitleOf(registry, entry.viewModel);
  if (title !== undefined) return title;
  const trimmed = trimSlashes(relative);
  const last = trimmed.slice(trimmed.lastIndexOf("/") + 1);
  return humanizeConstant(last.replace(/-/g, " "));
}

/** `title` unless the request is a routed tab's own page and `title` equals that tab's label or
 * the master's title — then undefined: the label is drawn once, by the tab. */
export function dedupeTitle(title: string | undefined): string | undefined {
  const { routes, registry, route } = ctx();
  if (!title || !title.trim() || route === null || route === undefined) return title;
  const chain = chainLinks(routes, route);
  if (chain.length < 2) return title;
  const [leaf, leafPath] = chain[chain.length - 1]!;
  if (declaresPage(leaf)) return title;
  if ("/" + norm(route) !== leafPath) return title;
  const [parent, parentPath] = chain[chain.length - 2]!;
  const relative = leafPath.slice(Math.min(parentPath.length, leafPath.length));
  const same = (a: string) => title.trim().toLowerCase() === a.trim().toLowerCase();
  if (same(tabLabel(registry, leaf, relative))) return undefined;
  const parentTitle = staticTitleOf(registry, parent.viewModel);
  if (parentTitle !== undefined && same(parentTitle)) return undefined;
  return title;
}

/** Where `wanted` (a type name) is mounted inside `route`: the SHORTEST prefix the authored table
 * answers with that view model (Java's ActionInstanceCreator.mountOf). */
export function mountOf(routes: RouteRegistry | undefined, route: string | null | undefined, wanted: string | null | undefined): string | undefined {
  if (!routes || route === null || route === undefined || !wanted) return undefined;
  const segments = norm(route).split("/").filter(Boolean);
  for (let n = 1; n <= segments.length; n++) {
    const prefix = segments.slice(0, n).join("/");
    if (routes.match(prefix)?.entry.viewModel === wanted) return "/" + prefix;
  }
  return undefined;
}

/** The match a request for `wanted` at `route` answers to: the one the whole route names, when it is
 * that page's (`path` and `path/:id` may be the same page), else where it is mounted. A crud answers
 * its own sub-routes too, and those are not its address. */
export function entryOf(routes: RouteRegistry | undefined, route: string | null | undefined, wanted: string | null | undefined, crud: boolean): ReturnType<RouteRegistry["match"]> | undefined {
  if (!routes) return undefined;
  const whole = route === null || route === undefined ? undefined : routes.match(route);
  return whole && !crud && whole.entry.viewModel === wanted ? whole : routes.match(mountOf(routes, route, wanted) ?? route ?? "");
}

/** The path parameters of the request route's chain, outermost first. */
export function chainParams(routes: RouteRegistry | undefined = ctx().routes, route: string | null | undefined = requestRoute()): Json {
  const out: Json = {};
  for (const [, path] of chainLinks(routes, route)) Object.assign(out, routes?.match(path)?.pathParams ?? {});
  return out;
}

function deepestPageLevel(chain: [RouteEntry, string][]): number {
  for (let i = chain.length - 1; i > 0; i--) if (declaresPage(chain[i]![0])) return i;
  return 0;
}

/** The reserved data key the `route` scope travels under (Java's RouteParamsData.KEY). */
export const ROUTE_PARAMS_KEY = "_routeParams";

/** The reserved data key the trail travels under (Java's RouteTrail.KEY). */
export const TRAIL_KEY = "_trail";

/** One level of the trail: its concrete path, its name when the server can tell it, its kind. */
export interface TrailLevel {
  route: string;
  label?: string;
  kind: "collection" | "record";
}

const ROUTE_PLACEHOLDER = /\$\{\s*route\.([A-Za-z_$][A-Za-z0-9_$]*)\s*}/g;

/** `template` with its `${route.x}` placeholders filled from `params`; undefined when there is no
 * template, a placeholder reads another scope, or a route value is missing (Java's
 * RouteTrail.labelOf). */
export function trailLabel(template: string | null | undefined, params: Json): string | undefined {
  if (!template || !template.trim()) return undefined;
  let missing = false;
  const filled = template.replace(ROUTE_PLACEHOLDER, (_m, name: string) => {
    const value = params[name];
    if (value === null || value === undefined) {
      missing = true;
      return "";
    }
    return String(value);
  });
  if (missing) return undefined;
  const label = filled.trim();
  return !label || label.includes("${") ? undefined : label;
}

/** A collection named by its last segment: `sales-orders` → Sales orders (Java's
 * RouteTrail.segmentLabel). */
export function segmentLabel(route: string): string | undefined {
  const trimmed = norm(route);
  const last = trimmed.slice(trimmed.lastIndexOf("/") + 1);
  if (!last || last.startsWith(":")) return undefined;
  return humanizeConstant(last.replace(/[-_]/g, " "));
}

/** The declared `kind:`, else the view model's `@level`, else a route ending in a `:param` is a
 * record and any other a collection. */
function levelKindOf(registry: MateuRegistry | undefined, entry: RouteEntry): "collection" | "record" {
  if (entry.kind) return entry.kind;
  const cls = registry?.byTypeName(entry.viewModel);
  const declared = cls ? classMarker<string>(cls, "level") : undefined;
  if (declared === "collection" || declared === "record") return declared;
  const segments = norm(entry.route).split("/");
  return (segments[segments.length - 1] ?? "").startsWith(":") ? "record" : "collection";
}

/** The route's title, else its layout's title, else its view model's static title (an app's
 * `@app("…")` title included). */
function trailTitleOf(routes: RouteRegistry, registry: MateuRegistry | undefined, entry: RouteEntry): string | undefined {
  if (entry.title && entry.title.trim()) return entry.title;
  const layoutTitle = routes.definitionTitleOf(entry.layout);
  if (layoutTitle !== undefined) return layoutTitle;
  const title = staticTitleOf(registry, entry.viewModel);
  if (title !== undefined) return title;
  const cls = registry?.byTypeName(entry.viewModel);
  const appTitle = cls ? classMarker<{ title?: string }>(cls, "app")?.title : undefined;
  return appTitle && appTitle.trim() ? appTitle : undefined;
}

/** The trail of `route`: one `{route, label, kind}` per level of its chain (Java's RouteTrail.of) —
 * a chain of two levels or more, answered exactly by its leaf, not under an `@app({ backLink:
 * "parent" })` ancestor; the mount root is no level. Empty otherwise. */
export function trailOf(routes: RouteRegistry | undefined, registry: MateuRegistry | undefined, route: string | null | undefined): TrailLevel[] {
  if (!routes || route === null || route === undefined) return [];
  const chain = chainLinks(routes, route);
  if (chain.length < 2) return [];
  const requested = "/" + norm(route.split(/[?#]/)[0]);
  if (requested !== chain[chain.length - 1]![1]) return [];
  if (insideBackLinkApp(routes, registry, route)) return [];
  const trail: TrailLevel[] = [];
  const params: Json = {};
  for (const [entry, path] of chain) {
    Object.assign(params, routes.match(path)?.pathParams ?? {});
    if (!norm(entry.route)) continue; // the mount root is the app, not a level
    const kind = levelKindOf(registry, entry);
    let label = trailLabel(trailTitleOf(routes, registry, entry), params);
    if (label === undefined && kind === "collection") label = segmentLabel(entry.route);
    trail.push(label !== undefined ? { route: path, label, kind } : { route: path, kind });
  }
  return trail.length < 2 ? [] : trail;
}

/** The increment with the `route` scope under `_routeParams` — and the trail under `_trail` — in
 * the data of each fragment that draws a view (Java's RouteParamsData.apply). */
export function withRouteParams(inc: Json, routes: RouteRegistry | undefined, route: string | null | undefined, registry?: MateuRegistry): Json {
  const fragments = inc["fragments"] as Json[] | undefined;
  if (!fragments?.length) return inc;
  const params = chainParams(routes, route);
  // the trail of the levels the user navigated travels next to it (Java's RouteTrail)
  const trail = trailOf(routes, registry, route);
  if (!Object.keys(params).length && !trail.length) return inc;
  for (const f of fragments) {
    if (!f || !f["component"]) continue;
    const data = f["data"];
    if (data !== undefined && data !== null && (typeof data !== "object" || Array.isArray(data))) continue;
    const out: Json = { ...((data as Json) ?? {}) };
    if (Object.keys(params).length) out[ROUTE_PARAMS_KEY] = { ...params };
    if (trail.length) out[TRAIL_KEY] = trail.map((l) => ({ ...l }));
    f["data"] = out;
  }
  return inc;
}

/** The names a listing's filters cannot change because the route fixes them (Java's
 * CrudlMapper.routeScope): the chain's path parameters, and a sub-resource island's `_scope`. */
export function routeScope(): Set<string> {
  const { routes, route } = ctx();
  const names = chainLinks(routes, route).length > 1 ? Object.keys(chainParams()) : [];
  return new Set([...names, ...routeScopeNames(route)]);
}

/** The scope names a sub-resource island's route carries (`_scope=a,b`). */
export function routeScopeNames(route: string | null | undefined): string[] {
  const marker = "_scope=";
  if (!route || !route.includes(marker)) return [];
  const value = route.slice(route.indexOf(marker) + marker.length).split(/[&?]/)[0]!;
  return value
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);
}

/** Whether the request is a sub-resource island whose listing draws no title of its own. */
export function hidesListingTitle(): boolean {
  const route = requestRoute();
  return !!route && route.includes("_hideTitle");
}

/** The chain's path parameters `cls` has a field for — what a new child record created under a
 * master starts with (Java's RouteChains.scopeValuesFor). */
export function scopeValuesFor(cls: Function | undefined): Json {
  const { routes, route } = ctx();
  if (!cls || chainLinks(routes, route).length < 2) return {};
  const params = chainParams(routes, route);
  const out: Json = {};
  for (const f of viewFields(cls)) if (camelCase(f.name) in params) out[f.name] = params[camelCase(f.name)];
  return out;
}

/** The ancestor of `route` that has to render it: the outermost link of its chain beyond
 * `consumed` when that link is an ANCESTOR backed by an app class (Java's
 * RouteChains.pendingAppAncestor). `[app type, its concrete path]`. */
export function pendingAppAncestor(routes: RouteRegistry | undefined, registry: MateuRegistry | undefined, route: string | null | undefined, consumed: string | null | undefined): [Function, string] | undefined {
  const chain = chainLinks(routes, route);
  if (chain.length < 2 || !registry) return undefined;
  const done = consumed === null || consumed === undefined || consumed === "_empty" ? "" : norm(consumed);
  let pending = chain.find(([, path]) => norm(path).length > done.length && (!done || norm(path).startsWith(done)));
  const pageLevel = deepestPageLevel(chain);
  if (pending && pageLevel > 0 && chain.indexOf(pending) < pageLevel) pending = chain[pageLevel];
  if (!pending || pending === chain[chain.length - 1] || !pending[0].viewModel) return undefined;
  const cls = registry.byTypeName(pending[0].viewModel);
  if (!cls || ownMarker(cls, "app") === undefined) return undefined;
  return [cls, pending[1]];
}

function pathSegments(path: string | null | undefined): string[] {
  const clean = (path ?? "").split("?")[0]!.split("#")[0]!;
  return clean.split("/").filter((s) => s.length > 0);
}

/**
 * The index of the strip's tab the path names — the key ending the LAST occurrence of
 * `ancestors + key` among the path's segments — or -1 (Java's `TabPaths.selectedIndex`, pinned by
 * `conformance/client/tab-paths.json`). The keys of tabs that are URLs are a SUFFIX of the record
 * level, outermost first: `/hotels/42/conditions/prices` opens `conditions` in the outer strip and
 * `prices` in the strip that tab holds (whose ancestors are `["conditions"]`).
 */
export function selectedTabIndex(path: string | null | undefined, ancestors: readonly (string | null | undefined)[], keys: readonly (string | null | undefined)[]): number {
  const segments = pathSegments(path);
  const outer = ancestors.filter((k): k is string => !!k);
  for (let i = segments.length - 1; i >= 0; i--) {
    const index = keys.findIndex((k) => !!k && k === segments[i]);
    if (index < 0 || i - outer.length < 0) continue;
    if (outer.every((k, j) => segments[i - outer.length + j] === k)) return index;
  }
  return -1;
}

/**
 * The tab key the request route names: `/vcn/7/gateways` opens Gateways; in a strip held by the
 * tab `conditions` (`ancestors`), `/hotels/42/conditions/prices` opens Prices.
 */
export function routedTabKey(keys: (string | undefined)[], ancestors: readonly string[] = []): string | undefined {
  const route = requestRoute();
  if (!route || !route.trim()) return undefined;
  const index = selectedTabIndex(trimTrailingSlashes(route.split("?")[0]!), ancestors, keys);
  return index < 0 ? undefined : keys[index];
}

// ── Back-link apps (Java's PageMapper + RouteChains.insideBackLinkApp) ─────────────────────────

/** Whether `route` runs through a chain ANCESTOR whose view model is an `@app({ backLink:
 * "parent" })` class. Only the class's own declaration counts — a code shell's `backLink` draws
 * the "← Parent" link without turning its pages' trails off (Java's behaviour). */
export function insideBackLinkApp(routes: RouteRegistry | undefined, registry: MateuRegistry | undefined, route: string | null | undefined): boolean {
  const chain = chainLinks(routes, route).map(([e]) => e);
  for (const entry of chain.slice(0, -1)) {
    const cls = registry?.byTypeName(entry.viewModel);
    const options = cls ? classMarker<{ backLink?: string }>(cls, "app") : undefined;
    if ((options?.backLink ?? "").toUpperCase() === "PARENT") return true;
  }
  return false;
}

function breadcrumbsOff(node: unknown, depth = 0): void {
  if (!node || typeof node !== "object" || depth > 200) return;
  if (Array.isArray(node)) {
    for (const x of node) breadcrumbsOff(x, depth + 1);
    return;
  }
  const n = node as Json;
  const md = n["metadata"] as Json | undefined;
  if (n["type"] === "ClientSide" && md && md["type"] === "Page") md["noBreadcrumbs"] = true;
  for (const [k, v] of Object.entries(n)) if (k !== "initialData" && k !== "data" && k !== "state") breadcrumbsOff(v, depth + 1);
}

/** The increment with `noBreadcrumbs` on every page it carries (children AND the components a
 * metadata record holds) when the request route runs under a back-link app. */
export function withBackLinkBreadcrumbs(inc: Json, routes: RouteRegistry | undefined, registry: MateuRegistry | undefined, route: string | null | undefined): Json {
  const fragments = inc["fragments"] as Json[] | undefined;
  if (!fragments?.length || !insideBackLinkApp(routes, registry, route)) return inc;
  for (const f of fragments) if (f?.["component"]) breadcrumbsOff(f["component"]);
  return inc;
}
