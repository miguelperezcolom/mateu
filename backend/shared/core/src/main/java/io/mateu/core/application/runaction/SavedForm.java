package io.mateu.core.application.runaction;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.domain.ComponentState;
import io.mateu.core.domain.out.UiIncrementMapperProvider;
import io.mateu.core.infra.declarative.orchestrators.HostSaveIslands;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers.PersistActionHandler;
import io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers.CrudFormComponentBuilder;
import io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers.EditorButtons;
import io.mateu.core.infra.declarative.orchestrators.editableview.EditableView;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.reflection.read.AllMethodsProvider;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.fluent.Component;
import java.util.List;
import java.util.function.Function;
import lombok.extern.slf4j.Slf4j;
import reactor.core.publisher.Mono;

/**
 * The form an action stores, which is not always in the page drawn from its route: an editable view
 * is drawn there to be read, and a crud whose forms open in a drawer is its list.
 *
 * @param type what the form is of; {@code Object} when its page does not say
 * @param drawn the form as its page draws it, in the mode it is saved in
 * @param saves whether the action is known to store it; if not, only when the form validates it
 */
@Slf4j
record SavedForm(
    Class<?> type, Function<RunActionCommand, Mono<UIIncrementDto>> drawn, boolean saves) {

  /**
   * The form {@code actionId} stores of {@code page}; null when it stores none.
   *
   * @param everyButton those of a crud's form that do not validate it too: they run on it
   */
  static SavedForm of(
      Object page, String actionId, UiIncrementMapperProvider mappers, boolean everyButton) {
    if (page instanceof EditableView<?, ?> view) {
      return "save".equals(actionId) && !view.readOnly()
          ? new SavedForm(
              HostSaveIslands.editorOf(view.getClass()),
              command -> DrawnLoads.page(view.editor(command.httpRequest()), command, mappers),
              true)
          : null;
    }
    if (page instanceof Crud<?, ?, ?, ?, ?, ?> crud) {
      return ofACrud(crud, actionId, everyButton);
    }
    if (page instanceof Wizard wizard) {
      return leavesAStep(wizard, actionId)
          ? new SavedForm(
              wizard.currentStepField().getType(),
              command -> DrawnLoads.page(wizard.getStep(), command, mappers),
              true)
          : null;
    }
    return new SavedForm(
        page.getClass(), command -> DrawnLoads.page(page, command, mappers), false);
  }

  private static SavedForm ofACrud(
      Crud<?, ?, ?, ?, ?, ?> crud, String actionId, boolean everyButton) {
    var persists = List.of("save", "create", PersistActionHandler.SAVE_AND_NEXT).contains(actionId);
    if (!persists
        && !actionId.startsWith(EditorButtons.EDIT_PREFIX)
        && !actionId.startsWith(EditorButtons.CREATE_PREFIX)) {
      return null;
    }
    var creation = "create".equals(actionId) || actionId.startsWith(EditorButtons.CREATE_PREFIX);
    if (creation ? !crud.canCreate() : !crud.canEdit()) {
      return null; // refused by the crud itself
    }
    Class<?> type = creation ? crud.creationFormClass() : crud.editorClass();
    if (!persists && !everyButton && !EditorButtons.validates(type, actionId, creation)) {
      return null;
    }
    return new SavedForm(
        type, command -> Mono.fromSupplier(() -> formOf(crud, creation, command)), true);
  }

  /**
   * The part {@code id} of the form an editable view, or a crud at this route or in its drawer,
   * has; null when it has none for this caller.
   */
  static DrawnLoads.Part partOf(
      Object page, String id, RunActionCommand command, UiIncrementMapperProvider mappers) {
    if (page instanceof EditableView<?, ?> view) {
      return view.readOnly()
          ? null
          : DrawnLoads.of(view.editor(command.httpRequest()), command, mappers)
              .map(drawn -> java.util.Optional.ofNullable(drawn.part(id)))
              .blockOptional() // off the request's own thread, as every load
              .flatMap(part -> part)
              .orElse(null);
    }
    return page instanceof Crud<?, ?, ?, ?, ?, ?> crud ? partOf(crud, id, command) : null;
  }

  private static DrawnLoads.Part partOf(
      Crud<?, ?, ?, ?, ?, ?> crud, String id, RunActionCommand command) {
    var path = String.valueOf(command.route()).split("\\?", 2)[0];
    var modes = path.endsWith("/new") ? List.of(true) : List.of(false, true);
    for (var creation : modes) {
      if (creation ? !crud.canCreate() : !crud.canEdit() || crud.readOnly()) {
        continue;
      }
      try {
        var part = DrawnLoads.in(formOf(crud, creation, command), command.httpRequest()).part(id);
        if (part != null) {
          return part;
        }
      } catch (MateuForbiddenException notTheirs) {
        // as if it were not there
      } catch (RuntimeException noRecord) {
        log.debug("no form to look for {} in: {}", id, noRecord.toString());
      }
    }
    return null;
  }

  private static UIIncrementDto formOf(
      Crud<?, ?, ?, ?, ?, ?> crud, boolean creation, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    var editor = PersistActionHandler.formOf(creation, httpRequest, crud);
    Component form = CrudFormComponentBuilder.build(creation, httpRequest, editor, crud);
    var drawn =
        ComponentState.wrap(
            form,
            editor,
            command.baseUrl(),
            command.route(),
            command.consumedRoute(),
            command.initiatorComponentId(),
            httpRequest);
    return UIIncrementDto.builder()
        .fragments(List.of(UIFragmentDto.builder().component(drawn).build()))
        .build();
  }

  /** Next, or what completes it. A draft may be incomplete, and going back stores nothing. */
  private static boolean leavesAStep(Wizard wizard, String actionId) {
    return "next".equals(actionId)
        || AllMethodsProvider.getAllMethods(wizard.getClass()).stream()
            .filter(method -> MetaAnnotations.isPresent(method, WizardCompletionAction.class))
            .anyMatch(method -> method.getName().equals(actionId));
  }
}
