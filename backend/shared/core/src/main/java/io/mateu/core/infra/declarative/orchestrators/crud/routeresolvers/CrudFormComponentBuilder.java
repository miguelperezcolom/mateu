package io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers;

import static io.mateu.core.domain.out.componentmapper.PageFormBuilder.getView;
import static io.mateu.core.domain.out.componentmapper.ReflectionPageMapper.getTitle;
import static io.mateu.core.infra.declarative.FormViewModel.createBadges;

import io.mateu.core.domain.out.componentmapper.DeclaredPageMetadata;
import io.mateu.core.domain.out.fragmentmapper.mappers.ValidationMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.PageView;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.List;

public class CrudFormComponentBuilder {

  public static Component build(
      boolean isCreation, HttpRequest httpRequest, Object editor, Crud orchestrator) {
    return build(isCreation, httpRequest, editor, orchestrator, false);
  }

  /**
   * @param buttonsAtBottom when true the cancel/save actions render as a bottom, right-aligned
   *     button row (via {@code PageView.buttons}) instead of the top toolbar — used for the
   *     edit-in-drawer mode so the actions sit at the foot of the drawer, the RDS "Create and Edit
   *     - Drawer" footer treatment. They stay inside the form page, so the action wiring is
   *     unchanged. The editor's own {@code @Button}s render under the form in either mode (before
   *     cancel/save in the bottom row), see {@link EditorButtons}.
   */
  public static Component build(
      boolean isCreation,
      HttpRequest httpRequest,
      Object editor,
      Crud orchestrator,
      boolean buttonsAtBottom) {
    Object viewModel = editor;
    String title;
    httpRequest.setAttribute("windowTitle", title = getTitle(viewModel, httpRequest));
    // The creation form and the edit form hide different fields, and the validations that travel
    // with the page are built separately from its content — see ValidationMapper.FOR_CREATION_FORM.
    httpRequest.setAttribute(ValidationMapper.FOR_CREATION_FORM, isCreation);
    if (!isCreation && editor != null) {
      // its technical id is shown read-only (TechnicalId.isLockedOnTheEditForm)
      httpRequest.setAttribute(
          io.mateu.core.domain.out.componentmapper.TechnicalId.EDITED_RECORD_CLASS,
          editor.getClass());
    }
    var buttons = buildToolbar(isCreation, orchestrator, httpRequest);
    // the edit drawer's "Save and next" (CrudDisplay.saveAndNext, the Redwood
    // spPrimaryActionAndNext): saves and moves the drawer on to the next row
    var saveAndNext =
        buttonsAtBottom
            && !isCreation
            && orchestrator.editInDrawer()
            && orchestrator.display().saveAndNext().shown();
    if (saveAndNext) {
      buttons.add(
          buttons.size() - 1,
          Button.builder()
              .label(
                  io.mateu.core.infra.declarative.BuiltInTexts.translate(
                      orchestrator.saveAndNextLabel(), httpRequest))
              .actionId("save-and-next")
              .disabled(!orchestrator.display().saveAndNext().enabled())
              .build());
    }
    var formActions = new ArrayList<Action>();
    formActions.add(
        Action.builder()
            .id(isCreation ? "create" : "save")
            .validationRequired(true)
            .bubble(true)
            .build());
    if (saveAndNext) {
      formActions.add(
          Action.builder().id("save-and-next").validationRequired(true).bubble(true).build());
    }
    // the editor's own @Button actions (insert, translate, preview…): under the form, bubbling to
    // the crud with the form's values like save does — see EditorButtons
    var editorButtons = EditorButtons.buttons(isCreation, editor, httpRequest);
    if (!editorButtons.isEmpty()) {
      formActions.addAll(EditorButtons.actions(isCreation, editor));
    }
    var builder =
        PageView.builder()
            .title(title)
            .style(orchestrator.getStyleForView())
            // the form's own @Toc / @PageWidth, else the crud's (DeclaredPageMetadata)
            .toc(DeclaredPageMetadata.toc(editor, orchestrator))
            .pageWidth(DeclaredPageMetadata.pageWidth(editor, orchestrator))
            .badges(createBadges(viewModel, httpRequest))
            .banners(
                io.mateu.core.domain.out.componentmapper.ReflectionPageMapper.getPageBanners(
                    viewModel, httpRequest))
            .content(
                getView(
                        editor,
                        "base_url",
                        httpRequest.runActionRq().route(),
                        httpRequest.runActionRq().consumedRoute(),
                        httpRequest.runActionRq().initiatorComponentId(),
                        httpRequest,
                        false,
                        isCreation)
                    .stream()
                    .toList())
            .actions(formActions);
    if (buttonsAtBottom) {
      // one bottom row: the editor's actions first, then cancel / save
      var row = new ArrayList<UserTrigger>(editorButtons);
      row.addAll(buttons);
      builder.buttons(row);
    } else {
      builder.toolbar(buttons);
      if (!editorButtons.isEmpty()) {
        builder.buttons(editorButtons);
      }
    }
    return builder.build();
  }

  private static List<UserTrigger> buildToolbar(
      boolean isCreation, Crud orchestrator, HttpRequest httpRequest) {
    List<UserTrigger> buttons = new ArrayList<>();
    if (!isCreation || !orchestrator.split()) {
      buttons.add(
          new Button(
              io.mateu.core.infra.declarative.BuiltInTexts.translate(
                  // edit in place: there is no view page to go back to — "cancel" reloads the
                  // record from the store, discarding the edits
                  !isCreation && orchestrator.recordPageEdits()
                      ? orchestrator.reloadLabel()
                      : orchestrator.cancelLabel(),
                  httpRequest),
              isCreation ? "cancel-new" : "cancel-edit"));
    }
    // The edit form persists through "save" (Crud.save → the editor's state); "create" would
    // route to saveNew with the CREATION form's (empty) state, silently discarding the edit.
    // Save is the primary action (RDS highlights it; the drawer footer / toolbar renders it
    // as the call-to-action).
    buttons.add(
        new Button(
                io.mateu.core.infra.declarative.BuiltInTexts.translate(
                    orchestrator.saveLabel(), httpRequest),
                isCreation ? "create" : "save")
            .toBuilder().buttonStyle(ButtonStyle.primary).build());
    return buttons;
  }
}
