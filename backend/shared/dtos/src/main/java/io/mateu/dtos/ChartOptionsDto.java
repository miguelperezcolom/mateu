package io.mateu.dtos;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.Builder;

/**
 * The chart's options, handed to Chart.js as {@code options}: no null members (see {@link
 * ChartScalesDto}).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@Builder
public record ChartOptionsDto(boolean maintainAspectRatio, ChartScalesDto scales) {}
