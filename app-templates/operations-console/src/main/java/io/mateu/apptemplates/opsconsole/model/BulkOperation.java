package io.mateu.apptemplates.opsconsole.model;

import java.time.LocalDateTime;

/** An action over many runs and how it went (contract resource {@code bulk-operations}). */
public record BulkOperation(
    String id,
    String action,
    String target,
    int total,
    int succeeded,
    int failed,
    BulkStatus status,
    String createdBy,
    LocalDateTime createdAt,
    LocalDateTime finishedAt) {

  public enum BulkStatus {
    RUNNING,
    COMPLETED,
    PARTIAL,
    FAILED
  }
}
