// A CollectionDetail page's request: its built-in actions (the listing's row-open `view` and
// `search`, the older `selectCollectionItem` / `filterCollection`) answered in place, and every
// render of it decorated with what the archetype adds to a reflected form — the rows in
// `data.collection`, the selection under `_selectedId`, its actions and its AutoSave trigger.
import { CollectionDetail } from "../uidl/archetypes.js";
import type { Json } from "../dtos/build.js";
import { typeName } from "./registry.js";
import type { RunActionRq } from "./request.js";
import type { Increment, SyncHandler } from "./sync.js";
import { increment } from "./sync.js";

export function isCollectionDetail(type: Function): boolean {
  return type.prototype instanceof CollectionDetail;
}

export async function handleCollectionDetail(handler: SyncHandler, type: Function, rq: RunActionRq): Promise<Increment> {
  handler.ensureClassAccess(type);
  const instance = handler.newInstance(type) as CollectionDetail;
  const state = rq.componentState ?? {};
  handler.bindState(instance, state);
  const selected = state[CollectionDetail.SELECTED_ID_KEY];
  if (selected !== null && selected !== undefined) instance.select(selected);
  const actionId = rq.actionId ?? "";
  // the URL is the selection: a reload, a shared link or Back/forward load ?item=
  if (!actionId) {
    const item = queryParam(rq.route, ITEM_PARAMETER);
    if (item !== undefined) instance.select(item);
  }
  const params = rq.parameters ?? {};
  if (actionId === "search") {
    return increment({
      fragments: [{ targetComponentId: handler.target(rq), data: { [CollectionDetail.COLLECTION_ID]: instance.collectionPage() }, action: "Replace" }],
    });
  }
  let picked: unknown;
  if (actionId === "view") {
    const clicked = params["_clickedRow"] as Json | undefined;
    const rowId = params["id"] ?? (clicked && typeof clicked === "object" ? clicked["id"] : undefined) ?? params["_item"];
    if (rowId !== null && rowId !== undefined) instance.select(rowId);
    picked = rowId;
  } else if (actionId === "selectCollectionItem") {
    instance.select(params["_item"]);
    picked = params["_item"];
  }
  const answer = !actionId || (CollectionDetail.ACTION_IDS as readonly string[]).includes(actionId) ? await handler.render(type, instance, rq) : await handler.runAction(type, instance, rq);
  const out = decorated(answer, type, instance);
  return actionId === "view" || actionId === "selectCollectionItem" ? withSelectionInUrl(out, rq, handler.target(rq), ITEM_PARAMETER, picked) : out;
}

/** CollectionDetail's query parameter (Java's CollectionDetail.URL_PARAMETER). */
export const ITEM_PARAMETER = "item";

const decode = (s: string) => {
  try {
    return decodeURIComponent(s.replace(/\+/g, " "));
  } catch {
    return s;
  }
};

/** The value of query parameter `name` of the route as the browser sent it, or undefined. */
export function queryParam(route: string | null | undefined, name: string): string | undefined {
  if (!route || !route.includes("?")) return undefined;
  for (const pair of route.slice(route.indexOf("?") + 1).split("#")[0]!.split("&")) {
    const at = pair.indexOf("=");
    const key = at < 0 ? pair : pair.slice(0, at);
    if (decode(key) !== name) continue;
    const value = decode(at < 0 ? "" : pair.slice(at + 1));
    return value.trim() ? value : undefined;
  }
  return undefined;
}

/** The page's URL with `name` set to `value`, every other query parameter kept. */
export function urlWith(route: string | null | undefined, name: string, value: string): string {
  const r = route ?? "";
  const at = r.indexOf("?");
  const path = at < 0 ? r : r.slice(0, at);
  const query = at < 0 ? "" : r.slice(at + 1);
  const kept = query ? query.split("&").filter((pair) => pair && decode(pair.split("=")[0]!) !== name) : [];
  kept.push(encodeURIComponent(name) + "=" + encodeURIComponent(value));
  return path + "?" + kept.join("&");
}

/** The answer with the selection written into the page's URL — the PushStateToHistory first, as
 * Java's SelectionInUrl puts it — so a reload, a shared link or Back/forward land on it. */
export function withSelectionInUrl(answer: Increment, rq: RunActionRq, target: string, name: string, value: unknown): Increment {
  if (value === null || value === undefined || !String(value).trim()) return answer;
  const push: Json = { targetComponentId: target, type: "PushStateToHistory", data: urlWith(rq.route, name, String(value)) };
  answer["commands"] = [push, ...((answer["commands"] as Json[]) ?? [])];
  return answer;
}

/** Every fragment rendering this page gets the archetype's data, state, actions and trigger. */
function decorated(answer: Increment, type: Function, instance: CollectionDetail): Increment {
  for (const f of (answer["fragments"] as Json[]) ?? []) {
    const c = f["component"] as Json | undefined;
    if (!c || c["type"] !== "ServerSide" || c["serverSideType"] !== typeName(type)) continue;
    const selection = { [CollectionDetail.SELECTED_ID_KEY]: instance._selectedId };
    c["initialData"] = { ...((c["initialData"] as Json) ?? {}), ...selection };
    f["state"] = { ...((f["state"] as Json) ?? {}), ...selection };
    f["data"] = { ...((f["data"] as Json) ?? {}), [CollectionDetail.COLLECTION_ID]: instance.collectionPage() };
    const actions = (c["actions"] as Json[]) ?? [];
    for (const id of CollectionDetail.ACTION_IDS) if (actions.every((a) => a["id"] !== id)) actions.push({ id, validationRequired: false });
    c["actions"] = actions;
    c["triggers"] = [...((c["triggers"] as Json[]) ?? []), { type: "AutoSave", actionId: CollectionDetail.REFRESH_ACTION, debounceMillis: CollectionDetail.REFRESH_DEBOUNCE_MILLIS }];
  }
  return answer;
}
