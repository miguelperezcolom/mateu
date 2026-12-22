package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * What ONE scope says about one field of a view: make it required (or optional), shown (or hidden),
 * read-only (or editable). {@code null} means "this scope says nothing about it" — each attribute
 * is inherited on its own down the scope chain, and the most specific scope that says something
 * wins (see {@link io.mateu.uidl.interfaces.FieldOverrideStore}).
 *
 * @param scope the scope key the entry belongs to ({@code global}, {@code site:BCN}, {@code
 *     user:ann}…)
 * @param fieldId the field's name
 * @param required {@code true} required, {@code false} optional, {@code null} as declared
 * @param visible {@code true} shown, {@code false} hidden, {@code null} as declared
 * @param readOnly {@code true} read-only, {@code false} editable, {@code null} as declared
 */
@Experimental("field rules by scope (since 3.4)")
@Builder
public record FieldOverride(
    String scope, String fieldId, Boolean required, Boolean visible, Boolean readOnly) {}
