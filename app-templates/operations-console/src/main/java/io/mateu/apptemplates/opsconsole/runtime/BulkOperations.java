package io.mateu.apptemplates.opsconsole.runtime;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.opsconsole.model.BulkOperation;
import io.mateu.apptemplates.opsconsole.model.BulkOperation.BulkStatus;
import io.mateu.core.infra.declarative.orchestrators.smartsearch.SmartSearchPage;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.PageWidth;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDateTime;
import org.springframework.beans.factory.annotation.Autowired;

/** Bulk operations — every action over many runs, who started it and how it went. */
@Title("Bulk operations")
@PageWidth(PageWidthStyle.FULL_WIDTH)
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class BulkOperations extends SmartSearchPage<BulkOperations.Filters, BulkOperations.Row> {

  @Autowired Backend backend;

  public static class Filters {
    public String action;
    public BulkStatus status;
  }

  public record Row(
      String id,
      String action,
      String target,
      @Label("Done") String progress,
      @Status(
              defaultStatus = StatusType.NONE,
              mappings = {
                @StatusMapping(from = "COMPLETED", to = StatusType.SUCCESS),
                @StatusMapping(from = "PARTIAL", to = StatusType.WARNING),
                @StatusMapping(from = "FAILED", to = StatusType.DANGER),
                @StatusMapping(from = "RUNNING", to = StatusType.INFO)
              })
          BulkStatus status,
      @Label("By") String createdBy,
      @Label("Started") LocalDateTime createdAt) {}

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var query = Pages.query(request, "createdAt");
    return Pages.listing(backend.port("bulk-operations", BulkOperation.class).list(query),
        b -> new Row(b.id(), b.action(), b.target(),
            b.succeeded() + " of " + b.total() + (b.failed() > 0 ? " · " + b.failed() + " failed" : ""),
            b.status(), b.createdBy(), b.createdAt()), query);
  }
}
