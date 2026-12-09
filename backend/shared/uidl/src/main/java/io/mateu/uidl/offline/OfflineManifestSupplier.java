package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;

/**
 * Implemented by an app class ({@code @UI}) to say, in one place, what the app takes offline: its
 * datasets and the screens that work on them — the code twin of {@code specs/ui/offline.yaml}
 * (which wins over it). Per-class {@link OfflineDataset}/{@link Offline} annotations still join.
 */
@Experimental("offline sync (3.x)")
public interface OfflineManifestSupplier {

  /** The app's offline manifest. */
  OfflineManifest offline();
}
