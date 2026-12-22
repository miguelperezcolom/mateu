package io.mateu.apptemplates.opsconsole;

import io.mateu.apptemplates.common.home.HomeDashboard;
import io.mateu.uidl.annotations.Title;
import java.util.Map;

/**
 * Metrics — the «Dashboard» template over the backend's {@code metrics} view (the home view's
 * shape over a time window): runs, success rate, p95 duration, runs per hour, by status, by
 * resource.
 */
@Title("Metrics · last 24 h")
public class MetricsDashboard extends HomeDashboard {

  @Override
  protected String viewName() {
    return "metrics";
  }

  @Override
  protected Map<String, String> viewParams() {
    return Map.of("window", "24h");
  }
}
