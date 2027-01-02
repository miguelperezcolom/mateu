package io.mateu.dtos;

import lombok.Builder;

/**
 * A chart.
 *
 * @param actionId the action that runs when a point, a bar or a slice is pressed, with {@code
 *     _label}, {@code _dataset}, {@code _index} and {@code _value}
 */
@Builder
public record ChartDto(
    ChartTypeDto chartType, ChartDataDto chartData, ChartOptionsDto chartOptions, String actionId)
    implements ComponentMetadataDto {}
