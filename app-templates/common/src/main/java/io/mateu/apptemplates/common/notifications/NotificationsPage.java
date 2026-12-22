package io.mateu.apptemplates.common.notifications;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.PageResult;
import io.mateu.apptemplates.common.backend.Queries;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.core.infra.declarative.orchestrators.smartsearch.SmartSearchPage;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Every notification of the caller — the full page behind the header bell, newest first: filter by
 * category, severity or unread, mark the checked ones (or all) as read.
 */
@Title("Notifications")
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class NotificationsPage
    extends SmartSearchPage<NotificationsPage.Filters, NotificationsPage.Row> {

  @Autowired Backend backend;

  public static class Filters {
    public String category;
    public Notification.Severity severity;
    @Label("Unread only") public boolean unread;
  }

  public record Row(
      String id,
      @Label("When") LocalDateTime createdAt,
      String title,
      String text,
      String category,
      @Status(
              defaultStatus = StatusType.NONE,
              mappings = {
                @StatusMapping(from = "success", to = StatusType.SUCCESS),
                @StatusMapping(from = "warning", to = StatusType.WARNING),
                @StatusMapping(from = "error", to = StatusType.DANGER),
                @StatusMapping(from = "info", to = StatusType.INFO)
              })
          Notification.Severity severity,
      @Label("Unread") boolean unread)
      implements Identifiable {}

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var query = Queries.of(request);
    if (query.sort() == null) {
      query = new Query(query.q(), query.page(), query.size(), "createdAt", true, query.filters(), Map.of());
    }
    var page = backend.port("notifications", Notification.class).list(query);
    return Queries.listing(
        new PageResult<>(
            page.items().stream()
                .map(n -> new Row(n.id(), n.createdAt(), n.title(), n.text(), n.category(), n.severity(), n.unread()))
                .toList(),
            page.total()),
        query);
  }

  @ListToolbarButton
  @Toolbar(order = 1)
  @Label("Mark as read")
  public Message markRead(List<Row> selection) {
    var result =
        backend.port("notifications", Notification.class)
            .actOnSelection(selection.stream().map(Row::id).toList(), "mark-read", Map.of());
    return Message.success(result.summary("marked as read"));
  }

  @ListToolbarButton(rowsSelectedRequired = false)
  @Toolbar(order = 2)
  @Label("Mark all as read")
  public Message markAllRead() {
    return Message.success(
        backend.port("notifications", Notification.class)
            .actOnCollection("mark-all-read", Map.of())
            .message());
  }
}
