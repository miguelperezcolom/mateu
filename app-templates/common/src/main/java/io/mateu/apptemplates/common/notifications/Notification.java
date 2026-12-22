package io.mateu.apptemplates.common.notifications;

import io.mateu.uidl.interfaces.Identifiable;
import java.time.LocalDateTime;

/** One of the caller's notifications (contract resource {@code notifications}). */
public record Notification(
    String id,
    String title,
    String text,
    String category,
    Severity severity,
    String route,
    boolean unread,
    LocalDateTime createdAt)
    implements Identifiable {

  public enum Severity {
    info,
    success,
    warning,
    error
  }

  public Notification read() {
    return new Notification(id, title, text, category, severity, route, false, createdAt);
  }

  @Override
  public String toString() {
    return title;
  }
}
