package io.mateu.apptemplates.opsconsole.model;

import java.time.LocalDateTime;

/** A run that cannot go on by itself (contract resource {@code incidents}). */
public record Incident(
    String id,
    String title,
    String resource,
    String run,
    String step,
    String error,
    Severity severity,
    IncidentStatus status,
    LocalDateTime openedAt,
    int occurrences,
    String assignee,
    String resolution) {

  public enum IncidentStatus {
    OPEN,
    ACKNOWLEDGED,
    RESOLVED
  }

  public Incident with(IncidentStatus newStatus, String newAssignee, String newResolution) {
    return new Incident(id, title, resource, run, step, error, severity, newStatus, openedAt, occurrences, newAssignee, newResolution);
  }
}
