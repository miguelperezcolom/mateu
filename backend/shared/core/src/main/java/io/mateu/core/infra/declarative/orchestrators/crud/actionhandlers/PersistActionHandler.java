package io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers;

import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.declarative.orchestrators.crud.CrudActionResult;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.NotificationVariant;
import io.mateu.uidl.data.UICommand;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class PersistActionHandler implements CrudOrchestratorActionHandler {

  /**
   * Request attribute a crud's {@code save}/{@code create} may set to replace the "Item saved
   * successfully" notification — e.g. "Sin cambios" when there was nothing to save.
   */
  public static final String SAVED_MESSAGE = "mateu.savedMessage";

  /**
   * The edit drawer's "Save and next" (the Redwood create-edit-drawer {@code
   * spPrimaryActionAndNext}): saves, then moves the drawer on to the next row of the listing.
   */
  public static final String SAVE_AND_NEXT = "save-and-next";

  /** The id of the drawer with the crud's own create or edit form. */
  public static final String DRAWER_ID = CrudDrawerBuilder.DRAWER_ID;

  @Override
  public boolean supports(String actionId, HttpRequest httpRequest) {
    return "save".equals(actionId) || "create".equals(actionId) || SAVE_AND_NEXT.equals(actionId);
  }

  @Override
  public Object handleAction(String actionId, HttpRequest httpRequest, Crud orchestrator) {
    var saveAndNext = SAVE_AND_NEXT.equals(actionId);
    if (saveAndNext) {
      // off or disabled: refused (403), not answered "not handled" as if the action did not exist
      io.mateu.core.infra.declarative.orchestrators.crud.CrudWriteGate.checkSaveAndNext(
          orchestrator);
    }
    var persistAction = saveAndNext ? "save" : actionId;
    // a crud that may not create / edit refuses the write itself (403), not only its button
    if ("create".equals(persistAction)) {
      io.mateu.core.infra.declarative.orchestrators.crud.CrudWriteGate.checkCreate(orchestrator);
    } else {
      io.mateu.core.infra.declarative.orchestrators.crud.CrudWriteGate.checkEdit(orchestrator);
    }
    // the write gates passed: a repeated Idempotency-Key may now answer from memory
    io.mateu.core.infra.security.stepup.StepUpGate.checkClass(
        orchestrator.metadataSource(), httpRequest);
    io.mateu.core.infra.idempotency.IdempotencyKeys.checkpoint(httpRequest);
    Object savedId;
    try {
      if (orchestrator.editInDrawer()) {
        // the drawer's form is not validated in the browser (see DrawerFormValidator)
        DrawerFormValidator.validate("create".equals(persistAction), httpRequest, orchestrator);
      }
      savedId =
          "save".equals(persistAction)
              ? io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls.save(
                  orchestrator, httpRequest)
              : io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls.create(
                  orchestrator, httpRequest);
    } catch (
        io.mateu.core.infra.declarative.orchestrators.crud.OptimisticLock.StaleEditException
            conflict) {
      // concurrent edit: don't persist — open the conflict dialog instead. It lands on the crud
      // component, so its buttons carry the edit form's state (initiatorState) themselves.
      return io.mateu.core.infra.declarative.orchestrators.crud.OptimisticLock.conflictDialog(
          "This record changed while you were editing it. Reload to see the changes (losing"
              + " yours) or overwrite them with your version.",
          "cancel-edit",
          persistAction,
          null,
          java.util.Map.of(
              "initiatorState",
              io.mateu.core.infra.declarative.orchestrators.crud.OptimisticLock.editorState(
                  httpRequest)),
          httpRequest);
    } catch (RuntimeException failure) {
      // drawer mode: a failed save keeps the drawer open and shows WHY inside it (the Redwood
      // create-edit-drawer error banner), with the values the user typed. A refusal (403) is not a
      // failed save to explain in the form: it stays a refusal, as it is on .NET.
      if (orchestrator.editInDrawer()
          && orchestrator.display().errorBanner().shown()
          && io.mateu.core.application.security.MateuForbiddenException.find(failure) == null) {
        var banner = errorBanner(persistAction, failure, httpRequest, orchestrator);
        if (banner != null) {
          return banner;
        }
      }
      throw failure;
    }
    // the audit trail's "on what": the record saved / created
    io.mateu.core.infra.observability.RequestObservation.recordId(httpRequest, savedId);
    // What the save said, if it said something ({@link #SAVED_MESSAGE}): "Sin cambios" for a save
    // that found nothing to change, instead of claiming it saved.
    var said = httpRequest.getAttribute(SAVED_MESSAGE);
    var message =
        Message.builder()
            .variant(said == null ? NotificationVariant.success : NotificationVariant.contrast)
            .text(said == null ? "Item saved successfully" : said.toString());
    if (offersAddAnother(persistAction, orchestrator)) {
      // "Add another" belongs to the create flow: the record just created opens on its view, and
      // the toast confirming it offers to start the next one (the crud's "new"). Not on the view
      // of an existing record, where it used to sit next to Edit.
      message
          .undoLabel(
              io.mateu.core.infra.declarative.BuiltInTexts.translate(
                  orchestrator.addAnotherLabel(), httpRequest))
          .undoActionId("new")
          .undoParameters(Map.of())
          .duration(10000);
    }
    var result =
        CrudActionResult.of(persistAction).withSavedId(savedId).withMessage(message.build());
    if (orchestrator.editInDrawer()) {
      if (saveAndNext) {
        var next = nextDrawer(savedId, httpRequest, orchestrator);
        if (next != null) {
          // the drawer stays open and is re-sent with the same id for the next row — the Add
          // fragment of an open overlay refreshes it in place — while the listing refreshes
          // through the same saved event the close would have emitted
          return List.of(
              result.messages().get(0),
              next,
              UICommand.markAsClean(),
              UICommand.dispatchEvent(Crud.SAVED_IN_DRAWER_EVENT));
        }
      }
      // drawer mode: persist, then close the drawer EMITTING the saved event — the listing
      // (which subscribes to it, see CrudTriggersBuilder) re-runs its search in place. No
      // navigation/re-render happens in this response: re-rendering the host here would kill
      // the drawer's owner before the close command finds the overlay.
      return List.of(
          result.messages().get(0),
          UICommand.markAsClean(),
          UICommand.closeModal(Crud.SAVED_IN_DRAWER_EVENT));
    }
    return result.withRoute("/" + savedId);
  }

  /**
   * Whether the confirmation of a save offers "Add another": only after CREATING a record on the
   * routed form (the drawer closes back onto the listing, whose New is right there), and only when
   * the crud can create.
   */
  static boolean offersAddAnother(String persistAction, Crud orchestrator) {
    return "create".equals(persistAction)
        && !orchestrator.editInDrawer()
        && !orchestrator.readOnly()
        && orchestrator.canCreate();
  }

  /**
   * A failure whose message was written for the user: a {@link io.mateu.uidl.UserFacingException},
   * or the validation refusal (the drawer's own check words it with the fields' labels).
   */
  private static boolean meantForTheUser(RuntimeException failure) {
    return failure instanceof io.mateu.uidl.UserFacingException
        || failure instanceof jakarta.validation.ConstraintViolationException;
  }

  /** The edit drawer for the row after the saved one, or null when it was the last. */
  private static Object nextDrawer(Object savedId, HttpRequest httpRequest, Crud orchestrator) {
    var nextId = orchestrator.nextIdAfter(savedId, httpRequest);
    if (nextId == null) {
      return null;
    }
    if (!io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls.mayOpen(
        orchestrator, nextId, true, httpRequest)) {
      return null; // not for this caller: the drawer closes, as after the last one
    }
    var editor =
        io.mateu.core.infra.security.PageScope.fromServer(
            io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls.editForm(
                orchestrator, nextId, httpRequest),
            httpRequest);
    httpRequest.setAttribute("selectedItem", editor);
    return CrudDrawerBuilder.build(
        false, orchestrator.editLabel(), editor, orchestrator, httpRequest);
  }

  /** What the form the request saves was made of: a new record, or the stored one it names. */
  @SuppressWarnings("unchecked")
  public static Object formOf(boolean creation, HttpRequest httpRequest, Crud orchestrator) {
    return creation
        ? io.mateu.core.infra.security.PageScope.notStored(
            orchestrator.creationForm(httpRequest), httpRequest)
        : io.mateu.core.infra.security.PageScope.fromServer(
            io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls.editForm(
                orchestrator,
                CrudIdExtractor.extractId(orchestrator, httpRequest),
                httpRequest),
            httpRequest);
  }

  /**
   * The open drawer re-sent with an error banner over the form and the values the user typed, or
   * null when the form cannot be rebuilt (the failure then surfaces as usual).
   */
  @SuppressWarnings("unchecked")
  private static Object errorBanner(
      String persistAction, RuntimeException failure, HttpRequest httpRequest, Crud orchestrator) {
    try {
      var creation = "create".equals(persistAction);
      var editor = formOf(creation, httpRequest, orchestrator);
      Map<String, Object> typed =
          new LinkedHashMap<>(io.mateu.core.infra.declarative.FormViewModel.toMap(editor));
      // what the user typed: the drawer's form bubbles its save with it as initiatorState
      typed.putAll(
          io.mateu.core.infra.declarative.orchestrators.crud.CrudFormState.of(httpRequest));
      // through the error boundary like any failed action: a UserFacingException / validation as
      // written, anything else the generic text + a reference (logged at ERROR) — the raw message
      // of a store exception (an SQL statement, its values) used to be shown in the drawer
      var said =
          meantForTheUser(failure)
              ? failure.getMessage()
              : io.mateu.core.application.runaction.ErrorBoundary.toMessage(
                      failure, persistAction, httpRequest)
                  .text();
      var message = said != null && !said.isBlank() ? said : "The record could not be saved";
      var responses = new ArrayList<Object>();
      responses.add(
          CrudDrawerBuilder.build(
              creation,
              creation ? orchestrator.newLabel() : orchestrator.editLabel(),
              editor,
              orchestrator,
              httpRequest,
              typed,
              message));
      var errors = new LinkedHashMap<String, List<String>>();
      if (failure instanceof jakarta.validation.ConstraintViolationException violations) {
        errors.putAll(
            DrawerFormValidator.fieldErrors(
                creation ? orchestrator.creationFormClass() : orchestrator.editorClass(),
                violations));
      }
      if (failure
          instanceof io.mateu.core.infra.declarative.orchestrators.crud.NumbersDoNotFit misfits) {
        misfits.fieldErrors().forEach((id, why) -> errors.put(id, List.of(why)));
      }
      if (!errors.isEmpty()) {
        // the refused fields are marked invalid on the form, as the browser's own check does
        responses.add(
            new io.mateu.dtos.UIFragmentDto(
                CrudDrawerBuilder.FORM_ID,
                null,
                null,
                Map.of("errors", errors, "_valid", false),
                io.mateu.dtos.UIFragmentActionDto.Replace,
                null));
      }
      // nothing takes focus: tell a screen-reader user too
      responses.add(UICommand.announceAssertive(message));
      return responses;
    } catch (RuntimeException cannotRebuild) {
      return null;
    }
  }
}
