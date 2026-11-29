package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;

/** What a change made on a device does to its record: creates, updates or deletes it. */
@Experimental("offline sync (3.x)")
public enum ChangeOp {
  CREATE,
  UPDATE,
  DELETE
}
