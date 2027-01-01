package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * A chart (bar, line, pie and others) drawn from labelled datasets.
 *
 * @param actionId the action that runs when a point, a bar or a slice is pressed; it is told {@code
 *     _label}, {@code _dataset} (the label of its series), {@code _index} and {@code _value}
 */
@Builder
public record Chart(
    ChartType chartType,
    ChartData chartData,
    ChartOptions chartOptions,
    String style,
    String cssClasses,
    String actionId)
    implements Component {

  /** The shape before actionId (kept for existing callers). */
  public Chart(
      ChartType chartType,
      ChartData chartData,
      ChartOptions chartOptions,
      String style,
      String cssClasses) {
    this(chartType, chartData, chartOptions, style, cssClasses, null);
  }

  public Chart() {
    this(ChartType.bar, ChartData.builder().build(), ChartOptions.builder().build(), "", "");
  }
}
