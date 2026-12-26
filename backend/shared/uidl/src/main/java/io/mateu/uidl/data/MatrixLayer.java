package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * A layer of a {@link MatrixGrid}: one of several values every cell can hold (allotment, sold,
 * available, rate), read from the cell's {@code values} by {@code id}. The user picks which layers
 * are shown, in the browser and without a round trip: with one, the cells show it; with several,
 * each row is drawn as one sub-row per layer. {@code editable} lets an editable row's cells be
 * edited in this layer, typed by {@code editor} (over the row's); {@code hidden} starts it
 * unticked.
 */
@Builder
@Experimental("matrix grid layers (since 3.4)")
public record MatrixLayer(
    String id, String label, boolean editable, boolean hidden, MatrixEditor editor) {

  public MatrixLayer(String id, String label) {
    this(id, label, false, false, null);
  }
}
