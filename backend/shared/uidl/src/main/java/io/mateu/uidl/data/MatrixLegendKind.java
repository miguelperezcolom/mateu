package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;

/** Whether a {@link MatrixLegendItem} explains a cell's fill or its mark (ring). */
@Experimental("matrix grid wave 2 (since 3.0)")
public enum MatrixLegendKind {
  fill,
  mark
}
