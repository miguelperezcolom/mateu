package io.mateu.apptemplates.opsconsole.runtime;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.opsconsole.model.Run;
import io.mateu.apptemplates.opsconsole.model.Run.RunStatus;
import io.mateu.apptemplates.opsconsole.model.Run.RunTrigger;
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
import io.mateu.uidl.data.ButtonColor;
import io.mateu.uidl.data.DateRange;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.data.UICommand;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Runs — «Smart search page» over every run: free text over ids and business keys, facets for
 * status, resource, trigger and when. A row opens the run ({@link RunDetail}); the checked rows are
 * retried or cancelled at once; «Retry all failed» retries every failed run as one bulk operation.
 */
@Title("Runs")
@PageWidth(PageWidthStyle.FULL_WIDTH)
@Trigger(type = TriggerType.OnLoad, actionId = "search")
@RowRoute("/runtime/run/${row.id}")
public class RunSearch extends SmartSearchPage<RunSearch.Filters, RunSearch.Row> {

  @Autowired Backend backend;

  public static class Filters {
    public RunStatus status;
    public String resource;
    public RunTrigger trigger;
    @Label("Started") public DateRange startedAt;
  }

  public record Row(
      String id,
      @Label("Resource") String resourceName,
      @Status(
              defaultStatus = StatusType.NONE,
              mappings = {
                @StatusMapping(from = "SUCCEEDED", to = StatusType.SUCCESS),
                @StatusMapping(from = "FAILED", to = StatusType.DANGER),
                @StatusMapping(from = "RUNNING", to = StatusType.INFO),
                @StatusMapping(from = "QUEUED", to = StatusType.INFO),
                @StatusMapping(from = "WAITING", to = StatusType.WARNING),
                @StatusMapping(from = "CANCELLED", to = StatusType.NONE)
              })
          RunStatus status,
      @Label("Business key") String correlationId,
      RunTrigger trigger,
      @Label("Started") LocalDateTime startedAt,
      @Label("Duration") String duration,
      int attempt)
      implements Identifiable {}

  @Override
  protected String pageSubtitle() {
    return "Every run of every resource, newest first";
  }

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var query = Pages.query(request, "startedAt");
    return Pages.listing(backend.port("runs", Run.class).list(query), RunSearch::row, query);
  }

  static Row row(Run r) {
    return new Row(r.id(), r.resourceName(), r.status(), r.correlationId(), r.trigger(), r.startedAt(),
        duration(r.durationMs()), r.attempt());
  }

  static String duration(Long ms) {
    if (ms == null) {
      return "";
    }
    return ms < 1000 ? ms + " ms" : ms < 60_000 ? String.format("%.1f s", ms / 1000.0) : (ms / 60_000) + " min " + (ms % 60_000) / 1000 + " s";
  }

  @ListToolbarButton
  @Toolbar(order = 1)
  @Label("Retry")
  public Object retrySelected(List<Row> selection) {
    return Pages.afterBatch(
        backend.port("runs", Run.class).actOnSelection(selection.stream().map(Row::id).toList(), "retry", Map.of()),
        "queued again");
  }

  @ListToolbarButton(confirmationRequired = true)
  @Toolbar(order = 2, buttonColor = ButtonColor.error)
  @Action(confirmationMessage = "Cancel the checked runs? Their open tasks are closed too.")
  @Label("Cancel")
  public Object cancelSelected(List<Row> selection) {
    return Pages.afterBatch(
        backend.port("runs", Run.class).actOnSelection(selection.stream().map(Row::id).toList(), "cancel", Map.of()),
        "cancelled");
  }

  @ListToolbarButton(rowsSelectedRequired = false, confirmationRequired = true)
  @Toolbar(order = 3)
  @Action(confirmationMessage = "Retry every failed run, of every resource, as one bulk operation?")
  @Label("Retry all failed")
  public Object retryAllFailed() {
    var result = backend.port("runs", Run.class).actOnCollection("retry-failed", Map.of());
    return List.of(Message.success(result.message()), UICommand.runAction("search"));
  }
}
