package io.mateu.uidl.data;

import lombok.Builder;

@Builder
public record ColumnAction(
    String methodNameInCrud,
    String label,
    String icon,
    boolean disabled,
    /** Why it is disabled for this row: its tooltip and accessible description. */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
        String disabledReason,
    /** A question ({@code ${…}} over the row's scope) confirmed before it runs. */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)") String confirm,
    /** The heading of the section it belongs to inside the row's menu. */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)") String section,
    /** A line before it in the row's menu. */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
        boolean separatorBefore,
    /** A submenu: set, this entry only opens its children (its own method is not run). */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
        java.util.List<ColumnAction> children,
    /**
     * How many related records are behind it ("Notes 3"): shown next to its label, capped at "25+".
     * A count greater than zero implies {@code populated}.
     */
    @io.mateu.uidl.annotations.Experimental("row action counts (since 3.4)") Integer count,
    /** It has data behind it: emphasised in the row's menu. */
    @io.mateu.uidl.annotations.Experimental("row action counts (since 3.4)") boolean populated) {

  /** The shape before row action counts (3.0.22 – 3.3). */
  public ColumnAction(
      String methodNameInCrud,
      String label,
      String icon,
      boolean disabled,
      String disabledReason,
      String confirm,
      String section,
      boolean separatorBefore,
      java.util.List<ColumnAction> children) {
    this(
        methodNameInCrud,
        label,
        icon,
        disabled,
        disabledReason,
        confirm,
        section,
        separatorBefore,
        children,
        null,
        false);
  }

  /** The shape before hierarchical actions (3.0.21). */
  public ColumnAction(String methodNameInCrud, String label, String icon, boolean disabled) {
    this(methodNameInCrud, label, icon, disabled, null, null, null, false, null, null, false);
  }

  /**
   * This action with the number of related records behind it ("Payments 12"); more than zero marks
   * it populated.
   */
  @io.mateu.uidl.annotations.Experimental("row action counts (since 3.4)")
  public ColumnAction withCount(Integer count) {
    return new ColumnAction(
        methodNameInCrud,
        label,
        icon,
        disabled,
        disabledReason,
        confirm,
        section,
        separatorBefore,
        children,
        count,
        populated || (count != null && count > 0));
  }

  /** A submenu of a row's actions. */
  @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
  public static ColumnAction submenu(String label, ColumnAction... children) {
    return new ColumnAction(
        null, label, "", false, null, null, null, false, java.util.List.of(children), null, false);
  }

  public ColumnAction(String methodNameInCrud, String label) {
    this(methodNameInCrud, label, "", false);
  }

  public ColumnAction(String methodNameInCrud, String label, String icon) {
    this(methodNameInCrud, label, icon, false);
  }

  public ColumnAction(String methodNameInCrud, String label, boolean disabled) {
    this(methodNameInCrud, label, "", disabled);
  }
}
