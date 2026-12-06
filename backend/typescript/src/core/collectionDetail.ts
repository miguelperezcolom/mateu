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
  const params = rq.parameters ?? {};
  if (actionId === "search") {
    return increment({
      fragments: [{ targetComponentId: handler.target(rq), data: { [CollectionDetail.COLLECTION_ID]: instance.collectionPage() }, action: "Replace" }],
    });
  }
  if (actionId === "view") {
    const clicked = params["_clickedRow"] as Json | undefined;
    const rowId = params["id"] ?? (clicked && typeof clicked === "object" ? clicked["id"] : undefined) ?? params["_item"];
    if (rowId !== null && rowId !== undefined) instance.select(rowId);
  } else if (actionId === "selectCollectionItem") instance.select(params["_item"]);
  const answer = !actionId || (CollectionDetail.ACTION_IDS as readonly string[]).includes(actionId) ? await handler.render(type, instance, rq) : await handler.runAction(type, instance, rq);
  return decorated(answer, type, instance);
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
