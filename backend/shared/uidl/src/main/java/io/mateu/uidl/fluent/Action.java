package io.mateu.uidl.fluent;

import lombok.Builder;
import lombok.With;

@Builder
@With
public record Action(
    String id,
    boolean background,
    boolean validationRequired,
    boolean confirmationRequired,
    boolean rowsSelectedRequired,
    ConfirmationTexts confirmationTexts,
    String modalStyle,
    String modalTitle,
    CustomEvent customEvent,
    String href,
    String js,
    boolean sse,
    String fieldsToValidate,
    boolean bubble,
    String shortcut,
    /** Client-side request ceiling in ms; 0 keeps the client default. */
    int timeoutMillis,
    /** Safe to re-send: the client may retry it on a transient failure. */
    boolean idempotent,
    /**
     * Client-side REST call instead of a server dispatch (@RestAction); null for normal actions.
     */
    io.mateu.uidl.data.RestAction restAction,
    /**
     * A declared client-side flow (coherence-plan #3): the {@link Step}s this action runs WITHOUT a
     * server round-trip. Every v0 verb lowers 1:1 to an existing wire command, so an action built
     * with {@code .steps(...)} runs on the current wire with no renderer change. Null/empty for a
     * normal server-dispatched action.
     */
    java.util.List<Step> steps,
    /**
     * What the action does, in words — documentation for whoever picks it from a list (the action
     * catalogue's entries, the visual editor's pickers). Never on the wire.
     */
    String description,
    /**
     * What the mobile app does when the action cannot reach the server: {@code QUEUE} keeps it in
     * its send queue and sends it once when the connection is back. Null = {@code FAIL}.
     */
    @io.mateu.uidl.annotations.Experimental("offline send queue (3.0 GA)")
        io.mateu.uidl.annotations.OfflinePolicy offline,
    /**
     * What the pressed button says while the action runs ({@code "Saving…"}); null keeps its own
     * label beside the spinner.
     */
    @io.mateu.uidl.annotations.Experimental("busy button (since 3.2)") String busyLabel) {

  /** The canonical constructor before {@link #busyLabel()} existed (binary compatibility). */
  public Action(
      String id,
      boolean background,
      boolean validationRequired,
      boolean confirmationRequired,
      boolean rowsSelectedRequired,
      ConfirmationTexts confirmationTexts,
      String modalStyle,
      String modalTitle,
      CustomEvent customEvent,
      String href,
      String js,
      boolean sse,
      String fieldsToValidate,
      boolean bubble,
      String shortcut,
      int timeoutMillis,
      boolean idempotent,
      io.mateu.uidl.data.RestAction restAction,
      java.util.List<Step> steps,
      String description,
      io.mateu.uidl.annotations.OfflinePolicy offline) {
    this(
        id,
        background,
        validationRequired,
        confirmationRequired,
        rowsSelectedRequired,
        confirmationTexts,
        modalStyle,
        modalTitle,
        customEvent,
        href,
        js,
        sse,
        fieldsToValidate,
        bubble,
        shortcut,
        timeoutMillis,
        idempotent,
        restAction,
        steps,
        description,
        offline,
        null);
  }

  /** The canonical constructor before {@link #offline()} existed (binary compatibility). */
  public Action(
      String id,
      boolean background,
      boolean validationRequired,
      boolean confirmationRequired,
      boolean rowsSelectedRequired,
      ConfirmationTexts confirmationTexts,
      String modalStyle,
      String modalTitle,
      CustomEvent customEvent,
      String href,
      String js,
      boolean sse,
      String fieldsToValidate,
      boolean bubble,
      String shortcut,
      int timeoutMillis,
      boolean idempotent,
      io.mateu.uidl.data.RestAction restAction,
      java.util.List<Step> steps,
      String description) {
    this(
        id,
        background,
        validationRequired,
        confirmationRequired,
        rowsSelectedRequired,
        confirmationTexts,
        modalStyle,
        modalTitle,
        customEvent,
        href,
        js,
        sse,
        fieldsToValidate,
        bubble,
        shortcut,
        timeoutMillis,
        idempotent,
        restAction,
        steps,
        description,
        null,
        null);
  }

  /**
   * The fluent action declared by an {@code @Action} annotation.
   *
   * <p>Lives here rather than in the wire mappers because it is a pure annotation-to-record reading
   * with no knowledge of the DTOs, and both the mappers and the {@code uidl} default methods that
   * advertise a toolbar method's behaviour need it (see {@link ToolbarButtons}).
   */
  public static Action of(io.mateu.uidl.annotations.Action annotation) {
    return Action.builder()
        .id(annotation.id())
        .validationRequired(annotation.validationRequired())
        .bubble(annotation.bubble())
        .fieldsToValidate(annotation.fieldsToValidate())
        .confirmationRequired(annotation.confirmationRequired())
        .rowsSelectedRequired(annotation.rowsSelectedRequired())
        .confirmationTexts(confirmationTextsOf(annotation))
        .modalStyle(annotation.modalStyle())
        .modalTitle(annotation.modalTitle())
        .customEvent(customEventOf(annotation))
        .href(annotation.href())
        .js(annotation.js())
        .background(annotation.background())
        .sse(annotation.sse())
        .shortcut(annotation.shortcut().isEmpty() ? null : annotation.shortcut())
        .timeoutMillis(annotation.timeoutMillis())
        .idempotent(annotation.idempotent())
        .offline(
            annotation.offline() == io.mateu.uidl.annotations.OfflinePolicy.FAIL
                ? null
                : annotation.offline())
        .busyLabel(annotation.busyLabel().isBlank() ? null : annotation.busyLabel())
        .build();
  }

  /**
   * Null unless the developer wrote at least one of the four texts — an all-blank record would make
   * the renderer paint an empty confirmation dialog instead of falling back to its own wording.
   */
  private static ConfirmationTexts confirmationTextsOf(io.mateu.uidl.annotations.Action a) {
    if (a.confirmationText().isEmpty()
        && a.confirmationMessage().isEmpty()
        && a.confirmationTitle().isEmpty()
        && a.confirmationDenialText().isEmpty()) {
      return null;
    }
    return ConfirmationTexts.builder()
        .title(a.confirmationTitle())
        .message(a.confirmationMessage())
        .confirmationText(a.confirmationText())
        .denialText(a.confirmationDenialText())
        .build();
  }

  private static CustomEvent customEventOf(io.mateu.uidl.annotations.Action a) {
    if (a.customEventName().isEmpty() && a.customEventDetail().isEmpty()) {
      return null;
    }
    return CustomEvent.builder()
        .eventName(a.customEventName())
        .detail(a.customEventDetail())
        .build();
  }
}
