package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;

/**
 * What a device does when a change it made offline meets a record someone else changed in the
 * meantime ({@link SyncDirection#BOTH} datasets): keep the server's, send its own anyway, merge
 * field by field, or ask the user (the default).
 */
@Experimental("offline sync (3.x)")
public enum ConflictPolicy {
  /** The server's record wins: the device drops its change. */
  SERVER_WINS,
  /** The device's change wins: it is sent again overwriting the server's record. */
  CLIENT_WINS,
  /** Fields changed on one side only are merged; a field changed on both sides is asked. */
  MERGE_FIELDS,
  /** The user decides, record by record. */
  ASK
}
