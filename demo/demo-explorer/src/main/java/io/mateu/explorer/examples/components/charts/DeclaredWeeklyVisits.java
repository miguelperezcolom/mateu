package io.mateu.explorer.examples.components.charts;

import io.mateu.uidl.data.Chart;
import io.mateu.uidl.data.ChartData;
import io.mateu.uidl.data.ChartDataset;
import io.mateu.uidl.data.ChartType;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** Each value in the series belongs to the label at the same position. */
public class DeclaredWeeklyVisits implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    var visits = ChartDataset.builder().label("Visitors").data(List.of(120d, 165d, 140d)).build();
    return Chart.builder()
        .chartType(ChartType.bar)
        .chartData(ChartData.builder()
            .labels(List.of("Mon", "Tue", "Wed"))
            .datasets(List.of(visits))
            .build())
        .build();
  }
}
