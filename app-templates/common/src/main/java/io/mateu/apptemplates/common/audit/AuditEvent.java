package io.mateu.apptemplates.common.audit;

import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.Identifiable;
import java.time.LocalDateTime;
import java.util.List;

/** One entry of the audit log (contract resource {@code audit-events}). */
public record AuditEvent(
    String id,
    @Label("When") LocalDateTime at,
    String actor,
    String action,
    @Label("Target") String targetType,
    @Label("Target id") String targetId,
    String summary,
    @Status(
            defaultStatus = StatusType.NONE,
            mappings = {
              @StatusMapping(from = "SUCCESS", to = StatusType.SUCCESS),
              @StatusMapping(from = "DENIED", to = StatusType.WARNING),
              @StatusMapping(from = "FAILED", to = StatusType.DANGER)
            })
        AuditOutcome outcome,
    List<AuditChange> changes)
    implements Identifiable {

  public enum AuditOutcome {
    SUCCESS,
    DENIED,
    FAILED
  }

  /** One changed field: what it was and what it became. */
  public record AuditChange(String field, String before, String after) {}

  @Override
  public String toString() {
    return summary != null ? summary : "Audit event " + id;
  }
}
