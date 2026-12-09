// A GeneralOverview page's request: the URL is the selection — a load reads `?record=` (a reload,
// a shared link, Back/forward), a switch writes it (Python's selection_in_url.RECORD).
import { GeneralOverview } from "../uidl/archetypePages.js";
import { queryParam, withSelectionInUrl } from "./collectionDetail.js";
import type { RunActionRq } from "./request.js";
import type { Increment, SyncHandler } from "./sync.js";

export function isGeneralOverview(type: Function): boolean {
  return type.prototype instanceof GeneralOverview;
}

export async function handleGeneralOverview(handler: SyncHandler, type: Function, rq: RunActionRq): Promise<Increment> {
  handler.ensureClassAccess(type);
  const instance = handler.newInstance(type) as GeneralOverview;
  handler.bindState(instance, rq.componentState ?? {});
  const actionId = rq.actionId ?? "";
  if (!actionId) {
    const record = queryParam(rq.route, GeneralOverview.URL_PARAMETER);
    if (record !== undefined) instance.record = record;
    return handler.render(type, instance, rq);
  }
  if (actionId === GeneralOverview.mateuRefresh.actionId) {
    // render first: it settles the record (the first option when none is picked yet)
    const answer = await handler.render(type, instance, rq);
    return withSelectionInUrl(answer, rq, handler.target(rq), GeneralOverview.URL_PARAMETER, instance.record);
  }
  return handler.runAction(type, instance, rq);
}
