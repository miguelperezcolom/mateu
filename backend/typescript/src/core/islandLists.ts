// A list embedded in a page (a `@subresource` or any orchestrator field: a list in a tab) moves
// INSIDE its tab: New, open, Edit, Cancel, Back and Save draw the next page of the crud where the
// list was, and the host page, its address and its window title stay as they are.
//
// A crud on a page of its own answers those buttons with a navigation to its `/new`, `/{id}`,
// `/{id}/edit`. Embedded, that navigation took the browser out of the record. Here it is followed on
// the server and its page answered in place, as an embedded EditableView does with its editor.
//
// What the page needs for the NEXT request travels in its state: that it is embedded, where inside
// the crud it is, and what the host fixes (its scope: `{bookingId: 7}`) — the forms have no such
// field, so without it Create would not know which record its rows belong to and Cancel would lose the
// page's scope (Java's RoutedPage + CrudNavigationAdjuster, Python's island_lists).
import { stripUndefined, type Json } from "../dtos/build.js";
import { Message } from "../uidl/messages.js";
import { trimTrailingSlashes } from "./paths.js";
import { viewFields } from "./reflection.js";
import { normalizeRoute, typeName } from "./registry.js";
import { currentRequest, withOverride, type RunActionRq } from "./request.js";
import { requestRoute } from "./routedTabs.js";
import { increment, type Increment } from "./sync.js";
import { EMBEDDED_MARKER, HIDE_TITLE_MARKER, SCOPE_MARKER } from "./subresources.js";
import * as scopeSeals from "./scopeSeals.js";
import type { Uploads } from "./uploads.js";

/** Where inside the crud the page is: `""` (the listing), `/new`, `/{id}`, `/{id}/edit`. */
export const INNER_ROUTE_KEY = "_islandRoute";
/** What the host page fixes of the crud, in the state of the crud's own pages. */
export const SCOPE_KEY = "_pageScope";
/** The commands that would tell the whole window what only happened in one of its tabs. */
const WINDOW_COMMANDS = ["SetWindowTitle", "PushStateToHistory"];

const isSet = (v: unknown): boolean => v === true || ["true", "1"].includes(String(v).toLowerCase());
const isJson = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

export function isEmbeddedList(rq: RunActionRq): boolean {
  return (rq.route ?? "").includes(EMBEDDED_MARKER) || isSet(rq.componentState?.[EMBEDDED_MARKER]);
}

/** The orchestrator's own fields the host gave a value: carried by the page, else (the island's
 *  first load) the ones its initial data brings. What the page carries wins over a form field of the
 *  same name. */
function scopeOf(uploads: Uploads | undefined, cls: Function, rq: RunActionRq): Json {
  // what the page sealed (scopeSeals: a request without the seal is refused)
  const fixed = scopeSeals.fixedScope(uploads, cls, rq);
  if (fixed) return scopeSeals.sealed(fixed);
  const state = rq.componentState ?? {};
  if (isJson(state[SCOPE_KEY])) return { ...state[SCOPE_KEY] };
  return Object.fromEntries(
    viewFields(cls)
      .filter((f) => state[f.name] !== undefined && state[f.name] !== null)
      .map((f) => [f.name, state[f.name]]),
  );
}

/** `inner(rq)` for an embedded list: the request put where its page says it is, and the answer kept
 *  inside the island. `recordTypes`: what its forms edit. */
export async function insideIsland(
  uploads: Uploads | undefined,
  cls: Function,
  baseRoute: string,
  rq: RunActionRq,
  inner: (rq: RunActionRq) => Promise<Increment>,
  recordTypes: (Function | undefined)[] = [],
): Promise<Increment> {
  const base = trimTrailingSlashes(baseRoute);
  const scope = scopeOf(uploads, cls, rq);
  const seal = scopeSeals.tokenOf(rq);
  const [path, query] = (rq.route ?? "").split("?", 2);
  const hidesTitle = (query ?? "").includes(HIDE_TITLE_MARKER) || isSet(rq.componentState?.[HIDE_TITLE_MARKER]);
  const state: Json = { ...(rq.componentState ?? {}), ...scope };
  // the island's markers, whichever way the client named it: its own route, or its host's
  let markers = (query ?? "").includes(EMBEDDED_MARKER) ? query! : `${EMBEDDED_MARKER}=1`;
  if (hidesTitle && !markers.includes(HIDE_TITLE_MARKER)) markers += `&${HIDE_TITLE_MARKER}=1`;
  if (Object.keys(scope).length && !markers.includes(SCOPE_MARKER + "=")) markers += `&${SCOPE_MARKER}=` + Object.keys(scope).join(",");
  if (seal && !markers.includes(scopeSeals.SEAL_MARKER + "=")) markers += `&${scopeSeals.SEAL_MARKER}=` + encodeURIComponent(seal);
  const route = "/" + normalizeRoute(path);
  let innerRoute = route.startsWith(base + "/") ? route.slice(base.length) : "";
  if (rq.actionId && innerRoute === "" && typeof state[INNER_ROUTE_KEY] === "string") innerRoute = state[INNER_ROUTE_KEY];
  const cameFrom = innerRoute;
  const at = (where: string, more: Partial<RunActionRq>): Promise<Increment> => {
    const moved = { ...rq, route: `${base}${where}?${markers}`, ...more };
    if ((requestRoute() ?? "").includes(EMBEDDED_MARKER)) return inner(moved);
    // the mapping reads the listing's title and its fixed filters from the request's route
    const routing = { ...(currentRequest().routing ?? { flags: [] }), route: moved.route };
    return withOverride({ routing }, () => inner(moved));
  };
  let answer = await at(innerRoute, { componentState: state });
  const commands = (answer["commands"] as Json[] | undefined) ?? [];
  const going = commands.find((c) => c["type"] === "NavigateTo");
  const target = typeof going?.["data"] === "string" ? going["data"] : undefined;
  if (target !== undefined && (trimTrailingSlashes(target) === base || target.startsWith(base + "/"))) {
    // one of the crud's own pages: drawn here, with what the navigation had to say
    innerRoute = trimTrailingSlashes(target.slice(base.length));
    const page = await at(innerRoute, { actionId: "", parameters: {}, componentState: { ...scope }, knownStructureHash: undefined } as Partial<RunActionRq>);
    answer = {
      ...page,
      commands: [...commands.filter((c) => c !== going), ...((page["commands"] as Json[] | undefined) ?? [])],
      messages: [...((answer["messages"] as Json[] | undefined) ?? []), ...((page["messages"] as Json[] | undefined) ?? [])],
    };
  }
  const carried: Json = { [EMBEDDED_MARKER]: true };
  if (hidesTitle) carried[HIDE_TITLE_MARKER] = true;
  const shown = scopeSeals.readable(cls, scope);
  if (Object.keys(shown).length) carried[SCOPE_KEY] = shown;
  if (seal) carried[scopeSeals.SEAL_MARKER] = seal;
  // back on the list: the client keeps one state for the tab, and the record's values left in it
  // would be read as the list's filters
  if (cameFrom && !innerRoute) Object.assign(carried, forgotten(state, recordTypes, scope));
  carried[INNER_ROUTE_KEY] = innerRoute;
  return keptInside(cls, answer, carried, shown, `${base}?${markers}`);
}

/** The answer of a list with no parent (its seal says so, whatever else the request carries: a record still
 *  being created, a page that gives it an empty one): no rows, and nothing to do in it. Its store is not asked.
 *  Undefined for any other list, and for the list's own drawing. */
export function ofNoParent(uploads: Uploads | undefined, cls: Function, baseRoute: string, rq: RunActionRq): Increment | undefined {
  const route = normalizeRoute((rq.route ?? "").split("?")[0]);
  // a list with no route of its own answers on _subresource/<page>/<field>
  const base = route.startsWith("_subresource/") ? route.split("/").slice(0, 3).join("/") : normalizeRoute(baseRoute);
  const inside = route !== base && route.startsWith(base ? `${base}/` : "");
  if ((!rq.actionId || rq.actionId === "__load__") && !inside) return undefined;
  const why = scopeSeals.noParent(uploads, cls, rq);
  if (!why) return undefined;
  if (rq.actionId !== "search") {
    const said = why === "new" ? "Save the record first" : "There is no record to work on here.";
    const text = currentRequest().translate?.(said) ?? said;
    return increment({ messages: [Message.info(text).toWire()] });
  }
  const page = { content: [], pageSize: Number(rq.componentState?.["size"]) || 10, pageNumber: 0, totalElements: 0 };
  return increment({ fragments: [stripUndefined({ targetComponentId: rq.initiatorComponentId ?? "", data: { crud: { page } }, action: "Replace" })] });
}

function forgotten(state: Json, recordTypes: (Function | undefined)[], scope: Json): Json {
  const names = new Set(recordTypes.flatMap((t) => (t ? viewFields(t).map((f) => f.name) : [])));
  return Object.fromEntries(
    Object.keys(state)
      .filter((k) => names.has(k.split("-", 1)[0]!) && !(k in scope))
      .map((k) => [k, null]),
  );
}

function keptInside(cls: Function, answer: Increment, carried: Json, scope: Json, island: string): Increment {
  const own = typeName(cls);
  const fragments = ((answer["fragments"] as Json[] | undefined) ?? []).map((fragment) => {
    const page = fragment["component"] as Json | undefined;
    // the form in a create/edit drawer is this list's too: its Save comes back inside the island, as the list's own
    const drawn = (page?.["metadata"] as Json | undefined)?.["content"] as Json | undefined;
    if (drawn?.["type"] === "ServerSide" && drawn["serverSideType"] === own) {
      const form = { ...drawn, route: island, initialData: { ...(drawn["initialData"] as Json), ...carried } };
      return { ...fragment, component: { ...page, metadata: { ...(page!["metadata"] as Json), content: form } } };
    }
    if (page?.["type"] !== "ServerSide" || page["serverSideType"] !== own) return fragment;
    // the list's own state names its scope as the crud's fields; a form's fields are its record's
    const initial = page["initialData"] as Json | undefined;
    const seeds = initial && Object.keys(initial).length ? initial : scope;
    return {
      ...fragment,
      component: { ...page, initialData: { ...seeds, ...carried } },
      state: { ...seeds, ...((fragment["state"] as Json | undefined) ?? {}), ...carried },
    };
  });
  const commands = ((answer["commands"] as Json[] | undefined) ?? []).filter((c) => !WINDOW_COMMANDS.includes(String(c["type"])));
  return { ...answer, fragments, commands };
}
