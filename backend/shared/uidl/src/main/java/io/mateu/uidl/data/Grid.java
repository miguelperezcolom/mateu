package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import java.util.List;
import lombok.Builder;

/**
 * A data table with columns, rows and optional tree, striping and border options. A tree starts
 * with its branches closed, or open with {@code expanded}; what the user opens stays open when the
 * rows are sent again.
 */
@Builder
public record Grid(
    String id,
    List<GridContent> content,
    Page<?> page,
    boolean tree,
    int size,
    String style,
    String cssClasses,
    boolean wrapCellContent,
    boolean compact,
    boolean noBorder,
    boolean noRowBorder,
    boolean columnBorders,
    boolean rowStripes,
    String vaadinGridCellBackground,
    String vaadinGridCellPadding,
    boolean expanded)
    implements Component {

  /**
   * The canonical constructor before {@code expanded} was added (kept for binary compatibility).
   */
  public Grid(
      String id,
      List<GridContent> content,
      Page<?> page,
      boolean tree,
      int size,
      String style,
      String cssClasses,
      boolean wrapCellContent,
      boolean compact,
      boolean noBorder,
      boolean noRowBorder,
      boolean columnBorders,
      boolean rowStripes,
      String vaadinGridCellBackground,
      String vaadinGridCellPadding) {
    this(
        id,
        content,
        page,
        tree,
        size,
        style,
        cssClasses,
        wrapCellContent,
        compact,
        noBorder,
        noRowBorder,
        columnBorders,
        rowStripes,
        vaadinGridCellBackground,
        vaadinGridCellPadding,
        false);
  }
}
