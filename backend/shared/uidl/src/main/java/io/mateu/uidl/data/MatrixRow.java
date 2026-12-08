package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import java.util.List;
import lombok.Builder;

/**
 * A row of a {@link MatrixGrid}: one {@link MatrixCell} per column, in column order. {@code
 * editable} lets its cells be edited in place; {@code emphasis} marks a total or key row.
 *
 * <p>Since wave 2: {@code children} are sub-rows drawn indented and shaded under it (room type ›
 * allotment / release / sold), folded by the user, starting folded when {@code collapsed}; {@code
 * editor} types its cells (number, integer, bounds); {@code attributes} are values shown in the
 * grid's {@code attributeColumns} and matched by its row filter.
 */
@Builder
@Experimental("matrix grid (since 3.0)")
public record MatrixRow(
    String id,
    String label,
    List<MatrixCell> cells,
    boolean editable,
    boolean emphasis,
    List<MatrixRow> children,
    boolean collapsed,
    MatrixEditor editor,
    java.util.Map<String, String> attributes) {

  public MatrixRow(
      String id, String label, List<MatrixCell> cells, boolean editable, boolean emphasis) {
    this(id, label, cells, editable, emphasis, null, false, null, null);
  }
}
