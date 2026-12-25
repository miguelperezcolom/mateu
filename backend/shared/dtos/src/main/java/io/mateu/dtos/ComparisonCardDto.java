package io.mateu.dtos;

import lombok.Builder;

@Builder
public record ComparisonCardDto(
    String title,
    String leftLabel,
    String leftValue,
    String rightLabel,
    String rightValue,
    String delta,
    String trend,
    /** Good when it falls: the delta keeps its arrow and swaps its color; omitted when false. */
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean lowerIsBetter)
    implements ComponentMetadataDto {}
