package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;
import java.util.List;
import lombok.Builder;

/**
 * An offline dataset declared in code (see {@link OfflineDatasetSupplier}) — the same attributes as
 * {@link OfflineDataset}, plus the {@link SyncSource} that serves it.
 */
@Experimental("offline sync (3.x)")
@Builder
public record OfflineDatasetDefinition(
    String name,
    SyncDirection direction,
    String key,
    ConflictPolicy conflicts,
    String keepFor,
    boolean refuseStale,
    boolean keepAfterPush,
    boolean wipeOnSignOut,
    int maxRecords,
    List<String> fileFields,
    Preload preload,
    List<Class<?>> covers,
    SyncSource<?> source) {

  public OfflineDatasetDefinition {
    direction = direction != null ? direction : SyncDirection.DOWN;
    key = key != null ? key : "";
    conflicts = conflicts != null ? conflicts : ConflictPolicy.ASK;
    keepFor = keepFor != null ? keepFor : "";
    maxRecords = maxRecords > 0 ? maxRecords : 10000;
    fileFields = fileFields != null ? List.copyOf(fileFields) : List.of();
    preload = preload != null ? preload : Preload.ALWAYS;
    covers = covers != null ? List.copyOf(covers) : List.of();
  }

  /** The definition {@code annotation} declares for {@code source}. */
  public static OfflineDatasetDefinition of(OfflineDataset annotation, SyncSource<?> source) {
    return new OfflineDatasetDefinition(
        annotation.name(),
        annotation.direction(),
        annotation.key(),
        annotation.conflicts(),
        annotation.keepFor(),
        annotation.refuseStale(),
        annotation.keepAfterPush(),
        annotation.wipeOnSignOut(),
        annotation.maxRecords(),
        List.of(annotation.fileFields()),
        annotation.preload(),
        List.of(annotation.covers()),
        source);
  }
}
