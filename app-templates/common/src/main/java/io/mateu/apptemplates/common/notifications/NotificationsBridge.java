package io.mateu.apptemplates.common.notifications;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.uidl.data.AppNotification;
import io.mateu.uidl.data.NotificationVariant;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * The header bell over the {@code notifications} port. A template's shell implements {@code
 * NotificationsSupplier} by delegating here, so the bell and the full page read the same resource.
 */
@Component
public class NotificationsBridge {

  private final Backend backend;
  private final Clock clock;

  public NotificationsBridge(Backend backend, Clock clock) {
    this.backend = backend;
    this.clock = clock;
  }

  public List<AppNotification> latest() {
    var query = new Query(null, 0, 20, "createdAt", true, Map.of(), Map.of());
    return backend.port("notifications", Notification.class).list(query).items().stream()
        .map(
            n ->
                AppNotification.builder()
                    .id(n.id())
                    .title(n.title())
                    .text(n.text())
                    .route(n.route())
                    .unread(n.unread())
                    .when(ago(n.createdAt()))
                    .category(n.category())
                    .variant(variant(n.severity()))
                    .build())
        .toList();
  }

  public void markRead(List<String> ids) {
    var port = backend.port("notifications", Notification.class);
    if (ids.contains("all")) {
      port.actOnCollection("mark-all-read", Map.of());
    } else {
      port.actOnSelection(ids, "mark-read", Map.of());
    }
  }

  public void dismiss(List<String> ids) {
    var port = backend.port("notifications", Notification.class);
    ids.forEach(port::delete);
  }

  String ago(LocalDateTime at) {
    if (at == null) {
      return null;
    }
    var minutes = Duration.between(at, LocalDateTime.now(clock)).toMinutes();
    if (minutes < 1) {
      return "just now";
    }
    if (minutes < 60) {
      return minutes + " min ago";
    }
    if (minutes < 24 * 60) {
      return (minutes / 60) + " h ago";
    }
    return (minutes / (24 * 60)) + " d ago";
  }

  static NotificationVariant variant(Notification.Severity severity) {
    if (severity == null) {
      return null;
    }
    return switch (severity) {
      case success -> NotificationVariant.success;
      case warning -> NotificationVariant.warning;
      case error -> NotificationVariant.error;
      default -> null;
    };
  }
}
