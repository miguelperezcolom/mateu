package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;
import java.util.Map;

/**
 * What a {@link SyncSource} answers to one change pushed by a device: {@link Accepted} (stored,
 * with its new version), {@link Rejected} (a validation or business refusal the user must fix) or
 * {@link Conflict} (someone changed the record since the device's base version).
 */
@Experimental("offline sync (3.x)")
public sealed interface PushOutcome
    permits PushOutcome.Accepted, PushOutcome.Rejected, PushOutcome.Conflict {

  /** Stored: the record's new version and the record as the server keeps it. */
  record Accepted(Object newVersion, Object stored) implements PushOutcome {}

  /** Refused: a message and, per field, what is wrong. */
  record Rejected(String message, Map<String, String> fieldErrors) implements PushOutcome {
    public Rejected {
      fieldErrors = fieldErrors != null ? Map.copyOf(fieldErrors) : Map.of();
    }
  }

  /** Changed by someone else since the device's base version: the server's record now. */
  record Conflict(Object current, Object currentVersion) implements PushOutcome {}

  /** Accepted. */
  static PushOutcome accepted(Object newVersion, Object stored) {
    return new Accepted(newVersion, stored);
  }

  /** Rejected with a message only. */
  static PushOutcome rejected(String message) {
    return new Rejected(message, Map.of());
  }

  /** In conflict with the server's record. */
  static PushOutcome conflict(Object current, Object currentVersion) {
    return new Conflict(current, currentVersion);
  }
}
