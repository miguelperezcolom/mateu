package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;
import java.util.List;

/**
 * Declares offline datasets in code, the programmatic twin of {@link OfflineDataset}: a bean of the
 * app answering the datasets it serves. A name declared both ways is the supplier's.
 */
@Experimental("offline sync (3.x)")
public interface OfflineDatasetSupplier {

  /** The datasets. */
  List<OfflineDatasetDefinition> datasets();
}
