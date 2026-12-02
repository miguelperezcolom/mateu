package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * A button drawn with a form field: the action it runs, its label and its icon (what
 * {@code @FieldAction} becomes).
 */
@Experimental("field actions (since 3.1)")
@Builder
public record FormFieldAction(String actionId, String label, String icon) {}
