package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * A tone that applies while an expression over the listing row ({@code row.amount < 0}) holds: on a
 * column it tones the cell, on a listing the row. Since 3.0.23.
 */
@Builder
@Experimental("tone by rule (3.0.23)")
public record ToneRule(String expression, String tone) {}
