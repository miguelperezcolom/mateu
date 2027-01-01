// Editable views: routing, the view ↔ editor toggle and the read-only gate (the ports'
// handle_orchestrated_view).
import { client, meta, newId, stripUndefined, type Json } from "../dtos/build.js";
import { aboutToRun, holdForStepUp } from "./stepUp.js";
import { methodMarkers } from "./reflection.js";
import { classMarker } from "../uidl/meta.js";
import { MateuForbiddenException, UserFacingException } from "../uidl/messages.js";
import type { EditableView } from "../uidl/editableViews.js";
import { structuredCloneObject, withoutHiddenInputs } from "./crud.js";
import { recordTitle } from "./mapper/titles.js";
import { answerLookup, isLookupSearch, nestedLookupActions } from "./lookups.js";
import { fieldActionsOf } from "./mapper/view.js";
import { normalizeRoute, typeName } from "./registry.js";
import type { RunActionRq } from "./request.js";
import type { Increment, SyncHandler } from "./sync.js";
import { clientValidations, describeViolations, formViolations, VALIDATION_TITLE } from "./validation.js";
import { trimSlashes } from "./paths.js";
import { fieldAt, ISLANDS, isHostSaveRequest, participatesInHostSave } from "./recordEditing.js";
import { EMBEDDED_MARKER, fieldClass } from "./subresources.js";
import { fromServer } from "./pageScope.js";
import * as scopeSeals from "./scopeSeals.js";
import { isEditableView } from "../uidl/editableViews.js";

export async function handleEditableView(handler: SyncHandler, cls: Function, baseRoute: string, rq: RunActionRq, savedWithHost = false): Promise<Increment> {
  handler.ensureClassAccess(cls);
  const view = new (cls as new () => EditableView)();
  // what the page it is embedded in fixes: from the page's seal, never from the request
  const fixed = scopeSeals.fixedScope(handler.mapper.uploads, cls, rq, savedWithHost);
  handler.bindState(view, scopeSeals.trustedState(rq.componentState, fixed), { fixed });
  if (fixed) scopeSeals.apply(view, fixed);
  const seal = scopeSeals.tokenOf(rq);
  const carried = seal === undefined ? {} : { [EMBEDDED_MARKER]: true, [scopeSeals.SEAL_MARKER]: seal };
  const aid = rq.actionId ?? "";
  const sub = trimSlashes(normalizeRoute(rq.route).slice(normalizeRoute(baseRoute).length));
  const editable = () => {
    if (view.readOnly()) throw new MateuForbiddenException(`edit: ${typeName(cls)} is read-only`);
  };
  // an island taking part in its host's save: always its editor, without Save / Cancel — the
  // host's Save posts its state and saves it (Java's EditableView.resolveInternalRoute)
  const hostSave = isHostSaveRequest(rq) && !view.readOnly();
  const page = async (editing: boolean): Promise<Increment> => {
    const model = fromServer((await (editing ? view.editor() : view.view())) as object);
    const modelType = model.constructor as Function;
    const readOnly = view.readOnly();
    const toolbar = hostSave
      ? []
      : editing
      ? [
          { type: "Button", label: "Cancel", actionId: "cancel-edit", buttonStyle: "tertiary" },
          { type: "Button", label: "Save", actionId: "save", buttonStyle: "primary" },
        ]
      : readOnly
        ? []
        : [{ type: "Button", label: "Edit", actionId: "edit" }];
    const fieldActions = [...nestedLookupActions(handler.mapper, modelType, model), ...fieldActionsOf(handler.mapper, modelType)];
    const actions = hostSave
      ? fieldActions
      : editing
      ? [...fieldActions, { id: "edit", validationRequired: true }, { id: "save", validationRequired: true }, { id: "cancel-edit", validationRequired: true }]
      : readOnly
        ? [{ id: "cancel-edit", validationRequired: true }]
        : [{ id: "edit", validationRequired: true }, { id: "save", validationRequired: true }, { id: "cancel-edit", validationRequired: true }];
    const title = handler.mapper.T(recordTitle(modelType, model));
    const component = stripUndefined({
      type: "ServerSide",
      id: newId(),
      serverSideType: typeName(cls),
      route: baseRoute + (editing ? "/edit" : ""),
      children: [client(meta("Page", { title, toolbar, toc: classMarker<boolean>(modelType, "toc") ?? classMarker<boolean>(cls, "toc") }), { children: handler.mapper.formCards(modelType, model, !editing) })],
      style: "width: 100%;",
      // the seal of what its page fixes, and that it is embedded, travel with each of its pages, as a
      // list's do: the next request is rebuilt from them
      initialData: { ...handler.mapper.formInitialData(modelType, model), ...carried },
      actions,
      triggers: [],
      rules: handler.mapper.mapRules(modelType, model),
      pageWidth: classMarker<string>(modelType, "pageWidth") ?? classMarker<string>(cls, "pageWidth"),
      pageType: editing ? "form" : "detail",
      confirmOnNavigationIfDirty: editing || classMarker<boolean>(modelType, "confirmDirty") || undefined,
      validations: clientValidations(handler.mapper, modelType, model),
    });
    return handler.fragmentResponse(title, component, rq, handler.lookupLabels(modelType, model));
  };
  const toggled = (inc: Increment, route: string, clean: boolean): Increment => {
    const t = handler.target(rq);
    const extra: Json[] = [];
    if (clean) extra.push({ targetComponentId: t, type: "MarkAsClean", data: null });
    extra.push({ targetComponentId: t, type: "PushStateToHistory", data: route });
    return { ...inc, commands: [...((inc["commands"] as Json[]) ?? []), ...extra] };
  };
  if (aid === "" && hostSave) return page(true);
  if (aid === "") {
    if (sub === "edit" || sub.endsWith("/edit")) {
      editable();
      return page(true);
    }
    return page(false);
  }
  if (aid === "edit") {
    editable();
    return toggled(await page(true), baseRoute + "/edit", false);
  }
  if (aid === "save") {
    editable();
    aboutToRun(cls, methodMarkers(cls, "save"), aid);
    const editor = (await view.editor()) as object;
    handler.bindState(editor, withoutHiddenInputs(editor.constructor as Function, rq.componentState ?? {}, "edit"), { record: true, saves: "edit" });
    const broken = formViolations(handler.mapper, editor.constructor as Function, editor);
    if (broken.length) throw new UserFacingException(describeViolations(broken), VALIDATION_TITLE);
    await view.save(editor);
    const answer = toggled(await page(false), baseRoute + "/view", true);
    return { ...answer, messages: [{ variant: "success", position: "middle", title: "", text: "Saved successfully", duration: 3000 }] };
  }
  if (aid === "cancel-edit") return toggled(await page(false), baseRoute + "/view", true);
  if (isLookupSearch(aid)) {
    // what is typed is not saved yet: on a copy, as the view may hand out what it stores
    const model = structuredCloneObject(fromServer((await (view.readOnly() ? view.view() : view.editor())) as object));
    handler.bindState(model, withoutHiddenInputs(model.constructor as Function, rq.componentState ?? {}, "edit"), { record: true });
    return answerLookup(handler, rq, model, [view]);
  }
  return handler.runAction(cls, view, rq);
}

/** The islands posted with a host's validated action (`_islands.<key>`) that its save saves. Only an island its host
 *  declared `@inline({ participatesInHostSave: true })` may be saved this way. */
export function hostSaveIslands(hostType: Function, rq: RunActionRq): { cls: Function; posted: Json }[] {
  const islands = rq.componentState?.[ISLANDS];
  if (!islands || typeof islands !== "object" || Array.isArray(islands)) return [];
  const out: { cls: Function; posted: Json }[] = [];
  for (const [key, posted] of Object.entries(islands as Json)) {
    if (!posted || typeof posted !== "object" || Array.isArray(posted)) continue;
    const field = fieldAt(hostType, key);
    const cls = field ? fieldClass(field) : undefined;
    if (!field || !cls || !isEditableView(cls)) continue;
    if (!participatesInHostSave(field)) {
      throw new MateuForbiddenException(`island does not take part in the host's save: ${key}`);
    }
    out.push({ cls, posted: posted as Json });
  }
  return out;
}

/** An island whose own save asks for step-up holds the whole save, before any of the islands is stored. */
export function holdIslands(islands: { cls: Function }[]): void {
  for (const { cls } of islands) holdForStepUp(cls, methodMarkers(cls, "save"), "save");
}

/**
 * Saves each of those islands with its own posted state, as its own Save would (Java's HostSaveIslands.saveIslands).
 * Runs before the host's action; a refusal stops it.
 */
export async function saveHostSaveIslands(handler: SyncHandler, islands: { cls: Function; posted: Json }[], rq: RunActionRq): Promise<void> {
  for (const { cls, posted } of islands) {
    const route = "/" + normalizeRoute(classMarker<string>(cls, "ui") ?? "");
    await handleEditableView(handler, cls, route, { ...rq, route, actionId: "save", componentState: posted, parameters: {} }, true);
  }
}
