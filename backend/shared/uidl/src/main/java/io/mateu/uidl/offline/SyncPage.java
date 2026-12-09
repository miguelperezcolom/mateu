package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;
import java.util.List;
import lombok.Builder;

/**
 * One page of what a device must apply to its copy of a dataset: the records added or changed since
 * its cursor, the keys deleted, the cursor to send next time and whether more pages follow. {@code
 * resetRequired} tells the device to drop its copy and replace it with what follows (an expired
 * cursor, a changed scope, a full page).
 */
@Experimental("offline sync (3.x)")
@Builder
public record SyncPage<T>(
    List<T> upserts,
    List<String> deletedKeys,
    String nextCursor,
    boolean more,
    boolean resetRequired) {

  public SyncPage {
    upserts = upserts != null ? List.copyOf(upserts) : List.of();
    deletedKeys = deletedKeys != null ? List.copyOf(deletedKeys) : List.of();
  }

  /** Nothing changed since {@code cursor}. */
  public static <T> SyncPage<T> unchanged(String cursor) {
    return new SyncPage<>(List.of(), List.of(), cursor, false, false);
  }

  /** The whole dataset, replacing the device's copy. */
  public static <T> SyncPage<T> full(List<T> records, String cursor) {
    return new SyncPage<>(records, List.of(), cursor, false, true);
  }
}
