package io.mateu.apptemplates.common.audit;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.Queries;
import io.mateu.core.infra.declarative.orchestrators.smartsearch.SmartSearchPage;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.PageWidth;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
import io.mateu.uidl.data.DateRange;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDateTime;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * The audit log — the «Smart search page» template, read-only, newest first: who did what to what,
 * when, with which result, and what changed. Filters: actor, action, target, outcome, date range.
 */
@Title("Audit log")
@PageWidth(PageWidthStyle.FULL_WIDTH)
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class AuditLog extends SmartSearchPage<AuditLog.Filters, AuditLog.Row> {

  @Autowired Backend backend;

  /** The facets of the search bar. Field names are the contract's filter names. */
  public static class Filters {
    public String actor;
    public String action;
    @Label("Target") public String targetType;
    public AuditEvent.AuditOutcome outcome;
    @Label("When") public DateRange at;
  }

  /** One result row; {@code changes} folds the changed fields into one line. */
  public record Row(
      String id,
      @Label("When") LocalDateTime at,
      String actor,
      String action,
      @Label("Target") String target,
      String summary,
      @Status(
              defaultStatus = StatusType.NONE,
              mappings = {
                @StatusMapping(from = "SUCCESS", to = StatusType.SUCCESS),
                @StatusMapping(from = "DENIED", to = StatusType.WARNING),
                @StatusMapping(from = "FAILED", to = StatusType.DANGER)
              })
          AuditEvent.AuditOutcome outcome,
      String changes) {}

  @Override
  protected String pageSubtitle() {
    return "Every change and every refused attempt, newest first";
  }

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var query = Queries.of(request);
    if (query.sort() == null) {
      query = new io.mateu.apptemplates.common.backend.Query(
          query.q(), query.page(), query.size(), "at", true, query.filters(), query.params());
    }
    var page = backend.port("audit-events", AuditEvent.class).list(query);
    return Queries.listing(
        new io.mateu.apptemplates.common.backend.PageResult<>(
            page.items().stream().map(AuditLog::row).toList(), page.total()),
        query);
  }

  static Row row(AuditEvent e) {
    return new Row(
        e.id(),
        e.at(),
        e.actor(),
        e.action(),
        e.targetType() + (e.targetId() == null ? "" : " " + e.targetId()),
        e.summary(),
        e.outcome(),
        e.changes() == null
            ? ""
            : e.changes().stream()
                .map(c -> c.field() + ": " + c.before() + " → " + c.after())
                .collect(Collectors.joining(" · ")));
  }
}
