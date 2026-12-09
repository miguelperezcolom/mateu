package io.mateu.dtos;

import lombok.Builder;

/** A tone that applies while an expression over the row ({@code row.amount < 0}) holds. */
@Builder
public record ToneRuleDto(String expression, String tone) {}
