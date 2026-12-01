package io.mateu.uidl.data;

import io.mateu.dtos.ActionOriginDto;
import io.mateu.uidl.annotations.Experimental;

/**
 * Where the running action came from, as the client tells it: how it was set off, the control that
 * fired it (its id, when a control did — useful when several buttons share one action) and the
 * field it belongs to (for a field's own actions). Read it with {@code httpRequest.actionOrigin()}.
 *
 * <p>It is CLIENT DATA: informative (logging, analytics, telling two buttons apart), never an input
 * to authorisation — a caller can send any origin it likes.
 */
@Experimental("action origin (since 3.0)")
public record ActionOrigin(ActionTrigger trigger, String controlId, String fieldId) {

  /** An origin the client did not tell. */
  public static final ActionOrigin UNKNOWN = new ActionOrigin(ActionTrigger.unknown, null, null);

  public ActionOrigin {
    trigger = trigger != null ? trigger : ActionTrigger.unknown;
    controlId = blankToNull(controlId);
    fieldId = blankToNull(fieldId);
  }

  /** The origin a request carries; {@link #UNKNOWN} when it carries none or an unknown kind. */
  public static ActionOrigin of(ActionOriginDto dto) {
    if (dto == null) {
      return UNKNOWN;
    }
    return new ActionOrigin(triggerOf(dto.kind()), dto.controlId(), dto.fieldId());
  }

  private static ActionTrigger triggerOf(String kind) {
    if (kind == null || kind.isBlank()) {
      return ActionTrigger.unknown;
    }
    for (var t : ActionTrigger.values()) {
      if (t.name().equalsIgnoreCase(kind.trim())) {
        return t;
      }
    }
    return ActionTrigger.unknown;
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value;
  }
}
