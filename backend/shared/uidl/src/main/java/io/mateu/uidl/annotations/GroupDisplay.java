package io.mateu.uidl.annotations;

/**
 * How a {@link GroupBy} listing shows its groups. Since 3.0.23.
 *
 * @see GroupBy#display()
 */
@Experimental("parent-span grouping (3.0.23)")
public enum GroupDisplay {
  /** A heading row per group (value, count and subtotals) above its rows — the default. */
  HEADER,
  /**
   * One row per child item, the group's (parent's) columns shown ONCE: on the rows that repeat the
   * group, the cells of {@link GroupBy#columns()} are left blank, and a stronger rule separates the
   * groups. No heading rows. Grids without row spans draw it this way on every renderer.
   */
  SPAN
}
