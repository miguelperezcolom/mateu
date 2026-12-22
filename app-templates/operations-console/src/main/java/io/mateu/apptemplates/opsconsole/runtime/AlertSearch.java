package io.mateu.apptemplates.opsconsole.runtime;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.opsconsole.model.Alert;
import io.mateu.apptemplates.opsconsole.model.Alert.AlertStatus;
import io.mateu.apptemplates.opsconsole.model.Severity;
import io.mateu.core.infra.declarative.orchestrators.smartsearch.SmartSearchPage;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.PageWidth;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;

/** Alerts — metric rules that fired: acknowledge them while you look, resolve them when it is over. */
@Title("Alerts")
@PageWidth(PageWidthStyle.FULL_WIDTH)
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class AlertSearch extends SmartSearchPage<AlertSearch.Filters, AlertSearch.Row> {

  @Autowired Backend backend;

  public static class Filters {
    public AlertStatus status;
    public Severity severity;
    public String resource;
  }

  public record Row(
      String id,
      String rule,
      String resource,
      @Status(
              defaultStatus = StatusType.NONE,
              mappings = {
                @StatusMapping(from = "CRITICAL", to = StatusType.DANGER),
                @StatusMapping(from = "HIGH", to = StatusType.DANGER),
                @StatusMapping(from = "MEDIUM", to = StatusType.WARNING),
                @StatusMapping(from = "LOW", to = StatusType.INFO)
              })
          Severity severity,
      @Status(
              defaultStatus = StatusType.NONE,
              mappings = {
                @StatusMapping(from = "FIRING", to = StatusType.DANGER),
                @StatusMapping(from = "ACKNOWLEDGED", to = StatusType.WARNING),
                @StatusMapping(from = "RESOLVED", to = StatusType.SUCCESS)
              })
          AlertStatus status,
      @Label("Value / threshold") String value,
      String summary,
      @Label("Fired") LocalDateTime firedAt)
      implements Identifiable {}

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var query = Pages.query(request, "firedAt");
    return Pages.listing(backend.port("alerts", Alert.class).list(query),
        a -> new Row(a.id(), a.rule(), a.resource(), a.severity(), a.status(), fmt(a.value()) + " / " + fmt(a.threshold()),
            a.summary(), a.firedAt()), query);
  }

  static String fmt(double d) {
    return d == Math.rint(d) ? String.valueOf((long) d) : String.valueOf(d);
  }

  @ListToolbarButton
  @Toolbar(order = 1)
  @Label("Acknowledge")
  public Object acknowledgeSelected(List<Row> selection) {
    return Pages.afterBatch(backend.port("alerts", Alert.class)
        .actOnSelection(selection.stream().map(Row::id).toList(), "acknowledge", Map.of()), "acknowledged");
  }

  @ListToolbarButton
  @Toolbar(order = 2)
  @Label("Resolve")
  public Object resolveSelected(List<Row> selection) {
    return Pages.afterBatch(backend.port("alerts", Alert.class)
        .actOnSelection(selection.stream().map(Row::id).toList(), "resolve", Map.of()), "resolved");
  }
}
