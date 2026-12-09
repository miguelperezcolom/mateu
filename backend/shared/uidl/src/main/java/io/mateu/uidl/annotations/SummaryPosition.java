package io.mateu.uidl.annotations;

/** Where a listing's summary band ({@link Summary}) is drawn. Since 3.0.23. */
@Experimental("listing summary band (3.0.23)")
public enum SummaryPosition {
  /** Between the filter bar and the rows (the default): always visible. */
  TOP,
  /** Under the rows. */
  BOTTOM
}
