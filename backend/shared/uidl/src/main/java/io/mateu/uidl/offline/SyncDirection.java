package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;

/**
 * Which way the records of an offline dataset travel between the server and a device: {@code DOWN}
 * (the device holds a read-only copy), {@code UP} (the device creates records and sends them), or
 * {@code BOTH}.
 */
@Experimental("offline sync (3.x)")
public enum SyncDirection {
  /** The device holds a copy it may read, never change. */
  DOWN,
  /** The device creates (and may change) records and sends them; it pulls nothing. */
  UP,
  /** The device holds a copy, changes it and sends the changes. */
  BOTH
}
