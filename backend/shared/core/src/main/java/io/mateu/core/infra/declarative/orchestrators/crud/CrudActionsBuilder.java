package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods;

import io.mateu.core.domain.out.fragmentmapper.mappers.FieldActionCollector;
import io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers.RecordToolbarActions;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.ToolbarButtons;
import io.mateu.uidl.interfaces.Auditable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.UploadEnabled;
import java.util.ArrayList;
import java.util.List;

final class CrudActionsBuilder {

  static List<Action> buildActions(Crud<?, ?, ?, ?, ?, ?> orchestrator, HttpRequest httpRequest) {
    var actions = new ArrayList<Action>();
    if (httpRequest.getAttribute("mediator") != null) {
      // only the writes the crud lets the user make (CrudWriteGate): an advertised write that the
      // gate then refuses would still be a 403, but nothing should invite it
      var mayEdit = CrudWriteGate.mayEdit(orchestrator);
      var mayCreate = CrudWriteGate.mayCreate(orchestrator);
      if (CrudWriteGate.mayDelete(orchestrator)) {
        actions.add(Action.builder().id("delete").build());
        if (orchestrator.restorable()) {
          // the Undo of an undoable delete (Restorable) bubbles here from the listing's toast
          actions.add(
              Action.builder().id(io.mateu.uidl.interfaces.Restorable.RESTORE_ACTION).build());
        }
      }
      if (mayEdit) {
        actions.add(Action.builder().id("save").build());
      }
      if (mayCreate) {
        actions.add(Action.builder().id("create").build());
      }
      if (mayEdit && orchestrator.editInDrawer() && orchestrator.display().saveAndNext().shown()) {
        // the edit drawer's "Save and next" bubbles to the mediator like save does
        actions.add(Action.builder().id("save-and-next").build());
      }
      if (mayCreate) {
        actions.add(Action.builder().id("new").build());
      }
      actions.add(Action.builder().id("view").build());
      if (mayEdit) {
        actions.add(Action.builder().id("edit").build());
      }
      actions.add(Action.builder().id("cancel-create").build());
      actions.add(Action.builder().id("cancel-view").build());
      actions.add(Action.builder().id("cancel-edit").build());
      actions.add(Action.builder().id("cancel-new").build());
      actions.add(Action.builder().id("action-on-row-*").build());
      actions.add(Action.builder().id("action-on-view-*").build());
      // the editor's own @Buttons on the edit / creation form bubble here (EditorButtons)
      if (mayEdit) {
        actions.add(
            Action.builder()
                .id(
                    io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers.EditorButtons
                            .EDIT_PREFIX
                        + "*")
                .build());
      }
      if (mayCreate) {
        actions.add(
            Action.builder()
                .id(
                    io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers.EditorButtons
                            .CREATE_PREFIX
                        + "*")
                .build());
      }
      if (InlineEditingGate.offered(orchestrator)) {
        actions.add(Action.builder().id("update-row").build());
      }
      // what its list sends up by its own name; asked there, not again here
      ListingOwnActions.actions(orchestrator.behaviourSource()).stream()
          .map(Action::id)
          .filter(id -> !id.startsWith(ListingOwnActions.PREFIX))
          .forEach(id -> actions.add(Action.builder().id(id).build()));
    }
    if (httpRequest.getAttribute("list") != null) {
      actions.add(Action.builder().id("search").build());
      if (InlineEditingGate.offered(orchestrator)) {
        actions.add(Action.builder().id("update-row").build());
      }
      if (CrudWriteGate.mayDelete(orchestrator)) {
        // an undoable delete (Restorable) asks for no confirmation: its toast offers Undo
        actions.add(
            Action.builder()
                .id("delete")
                .confirmationRequired(!orchestrator.restorable())
                .rowsSelectedRequired(true)
                .bubble(true)
                .build());
        if (orchestrator.restorable()) {
          actions.add(
              Action.builder()
                  .id(io.mateu.uidl.interfaces.Restorable.RESTORE_ACTION)
                  .validationRequired(false)
                  .bubble(true)
                  .build());
        }
      }
      // the Export buttons of the list toolbar (ListRouteResolver): advertised, or dropped
      actions.addAll(io.mateu.uidl.interfaces.Listing.exportActions(orchestrator));
      if (orchestrator.behaviourSource() instanceof UploadEnabled) {
        actions.add(Action.builder().id("import").build());
        actions.add(Action.builder().id("process-import").build());
      }
      if (orchestrator.behaviourSource() instanceof Auditable) {
        actions.add(Action.builder().id("history").build());
      }
      getAllMethods(orchestrator.behaviourSource().getClass()).stream()
          .filter(method -> MetaAnnotations.isPresent(method, ListToolbarButton.class))
          .forEach(
              method -> {
                var placement = MetaAnnotations.find(method, ListToolbarButton.class);
                actions.add(
                    FieldActionCollector.withBusyLabelOf(
                            method,
                            ToolbarButtons.toolbarAction(
                                "action-on-row-" + method.getName(),
                                MetaAnnotations.find(
                                    method, io.mateu.uidl.annotations.Action.class),
                                placement.confirmationRequired(),
                                placement.rowsSelectedRequired()))
                        .withBubble(true));
              });
      actions.addAll(ListingOwnActions.actions(orchestrator.behaviourSource()));
    }
    if (httpRequest.getAttribute("view") != null) {
      actions.addAll(
          RecordToolbarActions.ofCrud(orchestrator.behaviourSource().getClass(), httpRequest));
    }
    return actions;
  }
}
