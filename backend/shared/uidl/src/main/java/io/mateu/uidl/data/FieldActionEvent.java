package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * What a {@code @FieldAction} method is told: the field it was pressed on, the value the field held
 * in the browser, the language on screen (a multilingual field; null otherwise) and where the
 * action came from.
 *
 * <p>The value and the origin are CLIENT DATA: never an input to authorisation.
 */
@Experimental("field actions (since 3.1)")
@Builder
public record FieldActionEvent(String fieldId, Object value, String language, ActionOrigin origin) {

  public FieldActionEvent {
    origin = origin != null ? origin : ActionOrigin.UNKNOWN;
  }
}
