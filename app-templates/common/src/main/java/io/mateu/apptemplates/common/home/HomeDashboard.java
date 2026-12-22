package io.mateu.apptemplates.common.home;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.core.infra.declarative.orchestrators.dashboard.Dashboard;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.Chart;
import io.mateu.uidl.data.ChartData;
import io.mateu.uidl.data.ChartDataset;
import io.mateu.uidl.data.ChartType;
import io.mateu.uidl.data.DashboardPanel;
import io.mateu.uidl.data.MetricCard;
import io.mateu.uidl.data.MetricTrend;
import io.mateu.uidl.data.ResponsiveGrid;
import io.mateu.uidl.data.Scoreboard;
import io.mateu.uidl.data.Timeline;
import io.mateu.uidl.data.TimelineItem;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ActionHandler;
import io.mateu.uidl.interfaces.HttpRequest;
import java.net.URI;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * The home page — the «Dashboard» template drawn from the contract's {@code home} view: the KPIs
 * as a scoreboard (a KPI with a {@code route} opens it), one panel per chart and the recent
 * activity as a timeline. What the figures are is the backend's business; the layout is the
 * template's.
 */
@Title("Home")
public class HomeDashboard extends Dashboard implements ActionHandler {

  static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("d MMM, HH:mm");

  @Autowired Backend backend;

  /** The backend view this dashboard draws; another dashboard of the same shape overrides it. */
  protected String viewName() {
    return "home";
  }

  /** The view's parameters (none for the home). */
  protected Map<String, String> viewParams() {
    return Map.of();
  }

  @Override
  public Component component(HttpRequest httpRequest) {
    var view = backend.view(viewName(), viewParams(), HomeView.class);
    var items = new ArrayList<Component>();
    if (!view.kpis().isEmpty()) {
      items.add(Scoreboard.builder().id("home-kpis").metrics(view.kpis().stream().map(HomeDashboard::metric).toList()).build());
    }
    for (var chart : view.charts()) {
      items.add(
          DashboardPanel.builder()
              .id("chart-" + chart.id())
              .title(chart.title())
              .content(chart(chart))
              .build());
    }
    if (!view.recent().isEmpty()) {
      items.add(
          DashboardPanel.builder()
              .id("recent")
              .title("Recent activity")
              .content(
                  Timeline.builder()
                      .items(
                          view.recent().stream()
                              .map(
                                  r ->
                                      TimelineItem.builder()
                                          .title(r.title())
                                          .description(r.text())
                                          .timestamp(r.at() == null ? null : WHEN.format(r.at()))
                                          .build())
                              .toList())
                      .build())
              .build());
    }
    return new ResponsiveGrid(id(), List.of(), null, items, null, "align-items: stretch;");
  }

  static MetricCard metric(HomeView.Kpi kpi) {
    return MetricCard.builder()
        .id(kpi.id())
        .title(kpi.label())
        .value(kpi.value())
        .unit(kpi.unit())
        .trend(kpi.trend() == null ? null : MetricTrend.valueOf(kpi.trend()))
        .trendLabel(kpi.trendLabel())
        .actionId(kpi.route() == null ? null : "kpi-" + kpi.id())
        .build();
  }

  static Chart chart(HomeView.ChartSpec spec) {
    return Chart.builder()
        .chartType(ChartType.valueOf(spec.kind()))
        .chartData(
            ChartData.builder()
                .labels(spec.labels())
                .datasets(
                    spec.series().stream()
                        .map(s -> ChartDataset.builder().label(s.label()).data(s.data()).build())
                        .toList())
                .build())
        .build();
  }

  // ── a KPI opens its route ───────────────────────────────────────────────────────────────

  @Override
  public boolean supportsAction(String actionId) {
    return actionId != null && actionId.startsWith("kpi-");
  }

  @Override
  public Object handleAction(String actionId, HttpRequest httpRequest) {
    var id = actionId.substring("kpi-".length());
    return backend.view(viewName(), viewParams(), HomeView.class).kpis().stream()
        .filter(k -> k.id().equals(id) && k.route() != null)
        .findFirst()
        .map(k -> (Object) URI.create(k.route()))
        .orElse(null);
  }
}
