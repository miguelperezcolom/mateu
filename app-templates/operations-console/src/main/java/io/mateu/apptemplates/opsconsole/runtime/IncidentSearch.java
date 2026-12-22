package io.mateu.apptemplates.opsconsole.runtime;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.opsconsole.model.Incident;
import io.mateu.apptemplates.opsconsole.model.Incident.IncidentStatus;
import io.mateu.apptemplates.opsconsole.model.Severity;
import io.mateu.core.infra.declarative.orchestrators.smartsearch.SmartSearchPage;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.PageWidth;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.RowRoute;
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

/**
 * Incidents — runs that cannot go on by themselves, most severe first. A row opens the run;
 * Acknowledge takes the checked ones, Retry runs them again (and resolves them), Resolve closes
 * them with a note.
 */
@Title("Incidents")
@PageWidth(PageWidthStyle.FULL_WIDTH)
@Trigger(type = TriggerType.OnLoad, actionId = "search")
@RowRoute("/runtime/run/${row.run}")
public class IncidentSearch extends SmartSearchPage<IncidentSearch.Filters, IncidentSearch.Row> {

  @Autowired Backend backend;

  public static class Filters {
    public IncidentStatus status;
    public Severity severity;
    public String resource;
  }

  public record Row(
      String id,
      String title,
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
                @StatusMapping(from = "OPEN", to = StatusType.DANGER),
                @StatusMapping(from = "ACKNOWLEDGED", to = StatusType.WARNING),
                @StatusMapping(from = "RESOLVED", to = StatusType.SUCCESS)
              })
          IncidentStatus status,
      String run,
      String error,
      @Label("Opened") LocalDateTime openedAt,
      @Label("Times") int occurrences)
      implements Identifiable {}

  @Override
  protected String pageSubtitle() {
    return "Runs that need a decision: retry them, or resolve them with a note";
  }

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var query = Pages.query(request, "openedAt");
    return Pages.listing(backend.port("incidents", Incident.class).list(query),
        i -> new Row(i.id(), i.title(), i.severity(), i.status(), i.run(), i.error(), i.openedAt(), i.occurrences()), query);
  }

  @ListToolbarButton
  @Toolbar(order = 1)
  @Label("Acknowledge")
  public Object acknowledgeSelected(List<Row> selection) {
    return Pages.afterBatch(port().actOnSelection(ids(selection), "acknowledge", Map.of()), "acknowledged");
  }

  @ListToolbarButton
  @Toolbar(order = 2)
  @Label("Retry")
  public Object retrySelected(List<Row> selection) {
    return Pages.afterBatch(port().actOnSelection(ids(selection), "retry", Map.of()), "retried");
  }

  @ListToolbarButton(confirmationRequired = true)
  @Toolbar(order = 3)
  @Action(confirmationMessage = "Resolve the checked incidents without retrying their runs?")
  @Label("Resolve")
  public Object resolveSelected(List<Row> selection) {
    return Pages.afterBatch(
        port().actOnSelection(ids(selection), "resolve", Map.of("note", "Resolved from the incident list")), "resolved");
  }

  private io.mateu.apptemplates.common.backend.ResourcePort<Incident> port() {
    return backend.port("incidents", Incident.class);
  }

  static List<String> ids(List<Row> selection) {
    return selection.stream().map(Row::id).toList();
  }
}
