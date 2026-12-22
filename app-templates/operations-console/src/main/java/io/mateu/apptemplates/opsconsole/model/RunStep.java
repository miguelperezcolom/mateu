package io.mateu.apptemplates.opsconsole.model;

import java.time.LocalDateTime;

/** A step of a run (child {@code runs/{id}/steps}). */
public record RunStep(
    String name,
    StepStatus status,
    LocalDateTime startedAt,
    LocalDateTime endedAt,
    Long durationMs,
    int attempt,
    String error) {

  public enum StepStatus {
    PENDING,
    RUNNING,
    WAITING,
    SUCCEEDED,
    FAILED,
    SKIPPED,
    COMPENSATED
  }
}
