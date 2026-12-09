// One edit state across levels (design/backoffice-components.md A2/A5 — Java's HostSaveIslands,
// EmbeddedOrchestratorFieldBuilder.lazyLevel / isLevelRequest / isHostSaveRequest, LazyTabs).
//
// Islands that take part in their HOST's save post their state with the host's validated actions,
// under `componentState._islands.<key>` — the key being the island field's dash path in the host's
// state (`conditions-allotment`). Two kinds, told apart by the field the key names:
//  - a LEVEL — a nested form drawn as a lazy island (`@tab(…, { load: "ON_OPEN" })`): its state IS
//    part of the host's, merged into it under that path before the host is built (`mergeLevels`);
//  - an ORCHESTRATOR island — an editable-view field marked `@inline({ participatesInHostSave })`:
//    it owns its persistence and is saved, with its posted state, right before the host's
//    validated action runs (editableView.ts `saveHostSaveIslands`). A refusal stops the host's save.
import type { Json } from "../dtos/build.js";
import { viewFields, type FieldInfo } from "./reflection.js";
import { typeName, type MateuRegistry } from "./registry.js";
import type { RunActionRq } from "./request.js";
import { fieldClass, isOrchestrator } from "./subresources.js";
import { trimSlashes } from "./paths.js";

/** The component-state key carrying the islands' states. */
export const ISLANDS = "_islands";
/** The marker an island wrapper carries in its initialData / route: the key it posts under. */
export const HOST_SAVE_MARKER = "_hostSave";
/** Marker of a lazy tab's level island: the level is drawn without a page title of its own. */
export const LEVEL_MARKER = "_level";

/** Whether any field of a tab asks for it to be built on open (`load: "ON_OPEN"`). */
export function isLazyTab(fields: FieldInfo[]): boolean {
  return fields.some((f) => f.marker<{ load?: string }>("tab")?.load === "ON_OPEN");
}

/** Whether the field is an island taking part in the host's save (`@inline({ participatesInHostSave })`). */
export function participatesInHostSave(f: FieldInfo): boolean {
  return f.has("inline") && f.marker<boolean>("participatesInHostSave") === true;
}

function routeCarries(rq: RunActionRq | undefined, marker: string): boolean {
  return [rq?.route, rq?.serverSideComponentRoute].some((r) => typeof r === "string" && r.includes(marker));
}

/** Whether the request is a lazy tab's level island (no page title of its own). */
export function isLevelRequest(rq: RunActionRq | undefined): boolean {
  if (String(rq?.componentState?.[LEVEL_MARKER]) === "true") return true;
  return routeCarries(rq, LEVEL_MARKER + "=1");
}

/** Whether the request is an island taking part in its host's save. */
export function isHostSaveRequest(rq: RunActionRq | undefined): boolean {
  const marker = rq?.componentState?.[HOST_SAVE_MARKER];
  if (marker !== undefined && marker !== null) return true;
  return routeCarries(rq, HOST_SAVE_MARKER + "=");
}

/** The field a dash path names (`conditions-allotment`), walking the nested forms. */
export function fieldAt(cls: Function, path: string): FieldInfo | undefined {
  let current: Function | undefined = cls;
  let field: FieldInfo | undefined;
  for (const segment of path.split("-")) {
    if (!current || !segment) return undefined;
    field = viewFields(current).find((f) => f.name === segment);
    if (!field) return undefined;
    current = fieldClass(field);
  }
  return field;
}

/** The island's own values: its markers and the framework's private keys left behind. */
function dataOf(state: Json): Json {
  return Object.fromEntries(Object.entries(state).filter(([k]) => !k.startsWith("_")));
}

/**
 * The request with every LEVEL island's state merged into the host's under its path (the
 * flattened keys of that path dropped, so the island's values win) and `_islands` left with the
 * orchestrator islands only. Unchanged when nothing was posted.
 */
export function mergeLevels(rq: RunActionRq, hostType: Function | undefined): RunActionRq {
  const state = rq.componentState;
  const islands = state?.[ISLANDS];
  if (!hostType || !state || !islands || typeof islands !== "object" || Array.isArray(islands) || !Object.keys(islands).length) return rq;
  const merged: Json = { ...state };
  delete merged[ISLANDS];
  const orchestrators: Json = {};
  for (const [key, posted] of Object.entries(islands as Json)) {
    if (!key.trim() || !posted || typeof posted !== "object" || Array.isArray(posted)) continue;
    const field = fieldAt(hostType, key);
    // the state of an island the host does not hold is dropped
    if (!field) continue;
    if (isOrchestrator(fieldClass(field))) {
      orchestrators[key] = posted;
      continue;
    }
    for (const k of Object.keys(merged)) if (k === key || k.startsWith(key + "-")) delete merged[k];
    merged[key] = dataOf(posted as Json);
  }
  if (Object.keys(orchestrators).length) merged[ISLANDS] = orchestrators;
  return { ...rq, componentState: merged };
}

/**
 * The level a lazy island addresses: `/_level/<Declaring>/<key>` whose `key` walks a registered
 * view's nested forms to a field holding the request's server-side type. The route is only a
 * namespace — the level is found from the registered views, so a crafted request reaches no class
 * that is not a nested level of one of them.
 */
export function levelIsland(registry: MateuRegistry, route: string | null | undefined, serverSideType: string | null | undefined): Function | undefined {
  const parts = trimSlashes((route ?? "").split("?")[0]!).split("/");
  if (parts.length !== 3 || parts[0] !== "_level" || !serverSideType) return undefined;
  for (const host of registry.classes()) {
    const field = fieldAt(host, parts[2]!);
    const cls = field ? fieldClass(field) : undefined;
    if (cls && typeName(cls) === serverSideType && !isOrchestrator(cls)) return cls;
  }
  return undefined;
}
