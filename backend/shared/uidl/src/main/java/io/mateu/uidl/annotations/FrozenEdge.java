package io.mateu.uidl.annotations;

/**
 * The edge a {@link Frozen} listing column is kept at while the table scrolls sideways. Since 3.4.
 */
public enum FrozenEdge {
  /** The start edge (left in a left-to-right page): the column the eye starts a row with. */
  START,
  /** The end edge (right in a left-to-right page): a total or a status read after the row. */
  END
}
