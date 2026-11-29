package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.interfaces.HttpRequest;

/**
 * The port behind an offline dataset: what a device pulls ({@link SyncDirection#DOWN}/{@code BOTH})
 * and where the changes it made offline are applied ({@code UP}/{@code BOTH}). Annotate the bean
 * with {@link OfflineDataset}, or declare it through an {@link OfflineDatasetSupplier}.
 *
 * <p>Both calls run with the caller's identity, like any request: {@code pull} returns only the
 * records that person may hold. Mateu then removes the fields the caller may not read before they
 * leave, and checks every push like an online save before calling {@code push}.
 *
 * @param <T> the record type
 */
@Experimental("offline sync (3.x)")
public interface SyncSource<T> {

  /** The record type. */
  Class<T> type();

  /**
   * The changes visible to the caller since {@code cursor} ({@code null} = everything). The cursor
   * is opaque to Mateu: a timestamp, a change sequence, a content hash — the source's choice.
   */
  default SyncPage<T> pull(String cursor, int limit, HttpRequest httpRequest) {
    return SyncPage.unchanged(cursor);
  }

  /**
   * How many records the caller's copy will hold, roughly — shown on the device before it downloads
   * ("Download for offline · 1 234 records"); null when unknown (the default).
   */
  default Long estimate(HttpRequest httpRequest) {
    return null;
  }

  /** Applies one change made on a device. */
  default PushOutcome push(RecordChange<T> change, HttpRequest httpRequest) {
    throw new UnsupportedOperationException("This dataset takes no changes");
  }
}
