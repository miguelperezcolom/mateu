package io.mateu.dtos;

import lombok.Builder;

/**
 * A button drawn with a form field.
 *
 * @param actionId the action it runs, with {@code _fieldId} and {@code _value} (and {@code
 *     _language} for a multilingual field) as parameters
 * @param label the button's label
 * @param icon the button's icon, or null
 */
@Builder
public record FieldActionDto(String actionId, String label, String icon) {}
