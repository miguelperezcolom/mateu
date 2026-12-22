package io.mateu.apptemplates.common.backend.memory;

import io.mateu.apptemplates.common.audit.AuditEvent;
import io.mateu.apptemplates.common.audit.AuditEvent.AuditChange;
import io.mateu.apptemplates.common.audit.AuditEvent.AuditOutcome;
import io.mateu.apptemplates.common.contract.ResourceSpec;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The in-memory audit log: every create, change, delete, audited action and refusal of the sample
 * backend appends an entry. Read through {@link #resource()}, the {@code audit-events} port.
 */
public class AuditTrail {

  /** A changed field, before → after. */
  public record Change(String field, String before, String after) {}

  private final InMemoryResource<AuditEvent> events;
  private final Clock clock;
  private final AtomicInteger sequence = new AtomicInteger(5000);

  public AuditTrail(ResourceSpec auditEvents, Clock clock) {
    this.events = new InMemoryResource<>(auditEvents, AuditEvent.class, null, "AE-");
    this.clock = clock;
  }

  public InMemoryResource<AuditEvent> resource() {
    return events;
  }

  public void record(
      String actor,
      String action,
      String targetType,
      String targetId,
      String summary,
      String outcome,
      List<Change> changes) {
    events.put(
        new AuditEvent(
            "AE-" + sequence.incrementAndGet(),
            LocalDateTime.now(clock).withNano(0),
            actor,
            action,
            targetType,
            targetId,
            summary,
            AuditOutcome.valueOf(outcome),
            changes.stream().map(c -> new AuditChange(c.field(), c.before(), c.after())).toList()));
  }

  /** Seeds an entry at a given time — for the sample history. */
  public void seed(
      LocalDateTime at, String actor, String action, String targetType, String targetId, String summary) {
    events.put(
        new AuditEvent(
            "AE-" + sequence.incrementAndGet(),
            at,
            actor,
            action,
            targetType,
            targetId,
            summary,
            AuditOutcome.SUCCESS,
            List.of()));
  }

  /** The components that differ between two versions of a record. */
  public static List<Change> diff(Object before, Object after) {
    var changes = new ArrayList<Change>();
    var a = Records.values(before);
    var b = Records.values(after);
    for (var e : b.entrySet()) {
      var old = a.get(e.getKey());
      if (!Objects.equals(old, e.getValue())) {
        changes.add(new Change(e.getKey(), text(old), text(e.getValue())));
      }
    }
    return changes;
  }

  private static String text(Object value) {
    return value == null ? null : String.valueOf(value);
  }
}
