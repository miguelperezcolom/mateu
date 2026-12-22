package io.mateu.dtos;

import lombok.Builder;

/** KPI tile metadata for dashboards */
@Builder
public record MetricCardDto(
    String title,
    String value,
    String unit,
    MetricTrendDto trend,
    String trendLabel,
    String icon,
    String description,
    String actionId,
    /** The period the value covers ("Last 7 days"), shown under the value; optional. */
    String timeframe,
    /** True when a falling value is the good news: the trend swaps its color. Absent otherwise. */
    Boolean lowerIsBetter)
    implements ComponentMetadataDto {}
