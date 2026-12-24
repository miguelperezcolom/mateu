package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * A KPI tile for dashboards: a title, a prominent value, an optional trend indicator and an
 * optional drill-in action. Use inside a {@link Scoreboard} or a {@link DashboardLayout}.
 */
@Builder
public record MetricCard(
    String id,
    String title,
    String value,
    String unit,
    MetricTrend trend,
    String trendLabel,
    String icon,
    String description,
    String actionId,
    String style,
    String cssClasses,
    /**
     * The period the value covers ("Last 7 days", "This month", "Q3 2026"), shown under the value.
     * A number without its timeframe cannot be read; {@code null} shows nothing.
     */
    @Experimental("KPI timeframe (since 3.0)") String timeframe,
    /**
     * For a metric that is good when it falls (overdue invoices, incidents, waiting time): the
     * trend keeps its arrow and swaps its color, so "down" reads as good and "up" as bad.
     */
    @Experimental("KPI direction (since 3.3)") boolean lowerIsBetter,
    /** How it loads after the page; null = with it. */
    @io.mateu.uidl.annotations.Experimental("parts that load after the page (since 3.4)") Load load)
    implements Component {

  /** The shape before {@code load}, kept so code compiled against it keeps linking. */
  public MetricCard(
      String id,
      String title,
      String value,
      String unit,
      MetricTrend trend,
      String trendLabel,
      String icon,
      String description,
      String actionId,
      String style,
      String cssClasses,
      String timeframe,
      boolean lowerIsBetter) {
    this(
        id,
        title,
        value,
        unit,
        trend,
        trendLabel,
        icon,
        description,
        actionId,
        style,
        cssClasses,
        timeframe,
        lowerIsBetter,
        null);
  }

  /** The 3.0-alpha.411 shape (no timeframe), kept so code compiled against it keeps linking. */
  public MetricCard(
      String id,
      String title,
      String value,
      String unit,
      MetricTrend trend,
      String trendLabel,
      String icon,
      String description,
      String actionId,
      String style,
      String cssClasses) {
    this(
        id,
        title,
        value,
        unit,
        trend,
        trendLabel,
        icon,
        description,
        actionId,
        style,
        cssClasses,
        null,
        false);
  }

  /** The shape before {@code lowerIsBetter}, kept so code compiled against it keeps linking. */
  public MetricCard(
      String id,
      String title,
      String value,
      String unit,
      MetricTrend trend,
      String trendLabel,
      String icon,
      String description,
      String actionId,
      String style,
      String cssClasses,
      String timeframe) {
    this(
        id,
        title,
        value,
        unit,
        trend,
        trendLabel,
        icon,
        description,
        actionId,
        style,
        cssClasses,
        timeframe,
        false);
  }
}
