package io.mateu.apptemplates.opsconsole.model;

import java.time.LocalDateTime;

/** A metrics rule that fired (contract resource {@code alerts}). */
public record Alert(
    String id,
    String rule,
    String resource,
    Severity severity,
    AlertStatus status,
    LocalDateTime firedAt,
    double value,
    double threshold,
    String summary) {

  public enum AlertStatus {
    FIRING,
    ACKNOWLEDGED,
    RESOLVED
  }

  public Alert with(AlertStatus newStatus) {
    return new Alert(id, rule, resource, severity, newStatus, firedAt, value, threshold, summary);
  }
}
