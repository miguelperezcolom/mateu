package io.mateu.apptemplates.opsconsole.model;

import java.time.LocalDateTime;

/** Work a person must do for a run to go on (contract resource {@code tasks}). */
public record HumanTask(
    String id,
    String title,
    String kind,
    String resource,
    String run,
    String assignee,
    String candidateRole,
    TaskStatus status,
    Priority priority,
    LocalDateTime dueAt,
    LocalDateTime createdAt,
    String outcome,
    String detail) {

  public enum TaskStatus {
    OPEN,
    CLAIMED,
    COMPLETED
  }

  public enum Priority {
    LOW,
    NORMAL,
    HIGH
  }

  public HumanTask assignedTo(String who) {
    return new HumanTask(id, title, kind, resource, run, who, candidateRole,
        who == null ? TaskStatus.OPEN : TaskStatus.CLAIMED, priority, dueAt, createdAt, outcome, detail);
  }

  public HumanTask completed(String withOutcome) {
    return new HumanTask(id, title, kind, resource, run, assignee, candidateRole, TaskStatus.COMPLETED,
        priority, dueAt, createdAt, withOutcome, detail);
  }
}
