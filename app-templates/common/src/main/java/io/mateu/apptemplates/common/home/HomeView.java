package io.mateu.apptemplates.common.home;

import java.time.LocalDateTime;
import java.util.List;

/** The {@code home} view of the contract: KPIs, charts and recent activity. */
public record HomeView(List<Kpi> kpis, List<ChartSpec> charts, List<Recent> recent) {

  public HomeView {
    kpis = kpis == null ? List.of() : List.copyOf(kpis);
    charts = charts == null ? List.of() : List.copyOf(charts);
    recent = recent == null ? List.of() : List.copyOf(recent);
  }

  public record Kpi(
      String id, String label, String value, String unit, String trend, String trendLabel, String route) {}

  public record ChartSpec(
      String id, String title, String kind, List<String> labels, List<Series> series) {}

  public record Series(String label, List<Double> data) {}

  public record Recent(LocalDateTime at, String title, String text, String route) {}
}
