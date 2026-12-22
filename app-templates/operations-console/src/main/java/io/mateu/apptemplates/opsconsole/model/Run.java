package io.mateu.apptemplates.opsconsole.model;

import java.time.LocalDateTime;

/** One execution of a resource (contract resource {@code runs}). */
public record Run(
    String id,
    String resource,
    String resourceName,
    RunStatus status,
    RunTrigger trigger,
    LocalDateTime startedAt,
    LocalDateTime endedAt,
    Long durationMs,
    int attempt,
    String correlationId,
    String error,
    String waitingFor) {

  public enum RunStatus {
    QUEUED,
    RUNNING,
    WAITING,
    SUCCEEDED,
    FAILED,
    CANCELLED;

    public boolean finished() {
      return this == SUCCEEDED || this == FAILED || this == CANCELLED;
    }
  }

  public enum RunTrigger {
    manual,
    schedule,
    event,
    api
  }

  public Run retried(LocalDateTime at) {
    return new Run(id, resource, resourceName, RunStatus.QUEUED, trigger, at, null, null, attempt + 1, correlationId, null, null);
  }

  public Run cancelled(LocalDateTime at) {
    return new Run(id, resource, resourceName, RunStatus.CANCELLED, trigger, startedAt, at, java.time.Duration.between(startedAt, at).toMillis(), attempt, correlationId, "Cancelled by an operator", null);
  }

  public Run succeeded(LocalDateTime at) {
    return new Run(id, resource, resourceName, RunStatus.SUCCEEDED, trigger, startedAt, at, java.time.Duration.between(startedAt, at).toMillis(), attempt, correlationId, null, null);
  }
}
