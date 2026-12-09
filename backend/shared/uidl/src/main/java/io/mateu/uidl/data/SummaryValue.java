package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * One value of a summary band line: its label ({@code Total}), the value, how it reads ({@code
 * money}, {@code integer}, {@code number}, {@code string}; null = as is) and an optional tone.
 * Since 3.0.23.
 */
@Builder
@Experimental("listing summary band (3.0.23)")
public record SummaryValue(String label, Object value, String dataType, String tone) {}
