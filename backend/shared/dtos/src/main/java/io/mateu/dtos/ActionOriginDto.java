package io.mateu.dtos;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.Builder;

/**
 * Where an action request came from, as the CLIENT tells it: how it was triggered ({@code kind}:
 * click, shortcut, trigger, event, agent, system), the control that fired it ({@code controlId},
 * when one did) and the field it belongs to ({@code fieldId}, for a field's own actions).
 * Informative only — it is client data, never an input to authorisation.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
@Builder
public record ActionOriginDto(String kind, String controlId, String fieldId) {}
