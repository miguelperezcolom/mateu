package io.mateu.dtos;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.Builder;

/**
 * The chart's scales, handed to Chart.js as {@code options.scales}. Absent axes are left OUT, not
 * sent as null: Chart.js reads every key as a scale and a {@code "z": null} raised "Invalid scale
 * configuration for scale: z" in the browser console.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@Builder
public record ChartScalesDto(ChartAxisScaleDto y, ChartAxisScaleDto z) {}
