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
        java.util.List<ColumnAction> children) {

  /** The shape before hierarchical actions (3.0.21). */
  public ColumnAction(String methodNameInCrud, String label, String icon, boolean disabled) {
    this(methodNameInCrud, label, icon, disabled, null, null, null, false, null);
  }

  /** A submenu of a row's actions. */
  @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
  public static ColumnAction submenu(String label, ColumnAction... children) {
    return new ColumnAction(
        null, label, "", false, null, null, null, false, java.util.List.of(children));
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
