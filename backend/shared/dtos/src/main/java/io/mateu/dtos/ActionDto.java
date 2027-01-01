package io.mateu.dtos;

import java.util.List;
import lombok.Builder;
import lombok.With;

/**
 * A button
 *
 * @param id This action targetId
 * @param validationRequired If validation of the form is required for firing this action
 * @param confirmationRequired If confirmation of the form is required for firing this action
 * @param rowsSelectedRequired If rows selected from the crud is required for firing this action
 * @param confirmationTexts Confirmation dialog text
 * @param modalStyle The initialValue for the dialog style attribute
 * @param modalTitle The title of the confirmation dialog when confirmationTexts has none
 * @param customEvent In case a browser custom event is to be thrown
 * @param href The location to go to, in case we want this to act as a link
 * @param timeoutMillis Client-side request ceiling in ms for this action; 0 keeps the client
 *     default
 * @param idempotent Whether the client may re-send this action by itself after a transient failure
 */
@Builder
@With
public record ActionDto(
    String id,
    boolean validationRequired,
    boolean confirmationRequired,
    boolean rowsSelectedRequired,
    ConfirmationTextsDto confirmationTexts,
    String modalStyle,
    String modalTitle,
    CustomEventDto customEvent,
    String href,
    String js,
    boolean background,
    boolean sse,
    String fieldsToValidate,
    boolean bubble,
    String shortcut,
    int timeoutMillis,
    boolean idempotent,
    RestActionDto restAction,
    /**
     * A declared client-side flow (coherence-plan #3): the wire commands this action runs WITHOUT a
     * server round-trip. Lowered from the fluent {@code Action.steps} — every v0 verb is one
     * existing {@link UICommandDto} — so the frontend applies them with the command applier it
     * already has. Null/empty for a normal server-dispatched action.
     */
    List<UICommandDto> commands,
    /**
     * {@code "queue"} when the native app may keep the action in its offline send queue and send it
     * later with an {@code Idempotency-Key}; null otherwise (fail while offline).
     */
    String offline,
    /**
     * What the pressed button says while the action runs (a spinner is always shown inside it);
     * null keeps the button's own label.
     */
    String busyLabel) {}
