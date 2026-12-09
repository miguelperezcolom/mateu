package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;

/**
 * How cells of a {@link MatrixGrid} are selected: {@code none}; {@code cell} (one cell, Ctrl/⌘ adds
 * more); {@code range} (a rectangle — drag or Shift); {@code rowRange} (reading order, wrapping
 * across rows: a date range on a month × day strip).
 */
@Experimental("matrix grid wave 2 (since 3.0)")
public enum MatrixSelectionMode {
  none,
  cell,
  range,
  rowRange
}
