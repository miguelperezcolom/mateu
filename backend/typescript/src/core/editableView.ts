// Editable views: routing, the view ↔ editor toggle and the read-only gate (the ports'
// handle_orchestrated_view).
import { client, meta, newId, stripUndefined, type Json } from "../dtos/build.js";
import * as idempotency from "./idempotency.js";
import { classMarker } from "../uidl/meta.js";
import { MateuForbiddenException, UserFacingException } from "../uidl/messages.js";
import type { EditableView } from "../uidl/editableViews.js";
import { withoutHiddenInputs } from "./crud.js";
import { recordTitle } from "./mapper/titles.js";
import { fieldActionsOf } from "./mapper/view.js";
import { normalizeRoute, typeName } from "./registry.js";
import type { RunActionRq } from "./request.js";
import type { Increment, SyncHandler } from "./sync.js";
import { clientValidations, describeViolations, formViolations, VALIDATION_TITLE } from "./validation.js";
import { trimSlashes } from "./paths.js";

export async function handleEditableView(handler: SyncHandler, cls: Function, baseRoute: string, rq: RunActionRq): Promise<Increment> {
  handler.ensureClassAccess(cls);
  const view = new (cls as new () => EditableView)();
  handler.bindState(view, rq.componentState ?? {});
  const aid = rq.actionId ?? "";
  const sub = trimSlashes(normalizeRoute(rq.route).slice(normalizeRoute(baseRoute).length));
  const editable = () => {
    if (view.readOnly()) throw new MateuForbiddenException(`edit: ${typeName(cls)} is read-only`);
    // editable: a repeated Idempotency-Key may now be answered from memory
    idempotency.checkpoint();
  };
  const page = async (editing: boolean): Promise<Increment> => {
    const model = (await (editing ? view.editor() : view.view())) as object;
    const modelType = model.constructor as Function;
    const readOnly = view.readOnly();
    const toolbar = editing
      ? [
          { type: "Button", label: "Cancel", actionId: "cancel-edit", buttonStyle: "tertiary" },
          { type: "Button", label: "Save", actionId: "save", buttonStyle: "primary" },
        ]
      : readOnly
        ? []
        : [{ type: "Button", label: "Edit", actionId: "edit" }];
    const actions = editing
      ? [...fieldActionsOf(handler.mapper, modelType), { id: "edit", validationRequired: true }, { id: "save", validationRequired: true }, { id: "cancel-edit", validationRequired: true }]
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
      initialData: handler.mapper.formInitialData(modelType, model),
      actions,
      triggers: [],
      rules: handler.mapper.mapRules(modelType, model),
      pageWidth: classMarker<string>(modelType, "pageWidth") ?? classMarker<string>(cls, "pageWidth"),
      pageType: editing ? "form" : "detail",
      confirmOnNavigationIfDirty: editing || undefined,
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
    const editor = (await view.editor()) as object;
    handler.bindState(editor, withoutHiddenInputs(editor.constructor as Function, rq.componentState ?? {}, "edit"));
    const broken = formViolations(handler.mapper, editor.constructor as Function, editor);
    if (broken.length) throw new UserFacingException(describeViolations(broken), VALIDATION_TITLE);
    await view.save(editor);
    const answer = toggled(await page(false), baseRoute + "/view", true);
    return { ...answer, messages: [{ variant: "success", position: "middle", title: "", text: "Saved successfully", duration: 3000 }] };
  }
  if (aid === "cancel-edit") return toggled(await page(false), baseRoute + "/view", true);
  return handler.runAction(cls, view, rq);
}
