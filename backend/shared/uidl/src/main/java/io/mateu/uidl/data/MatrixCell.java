package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * A cell of a {@link MatrixGrid}: its displayed {@code value}, an optional {@code tone} (info,
 * success, warning, danger, neutral — the cell's FILL) and whether it is a {@code link} that runs
 * the grid's cellActionId.
 *
 * <p>Since wave 2 (all {@code @Experimental}): {@code mark} is a second, independent state drawn as
 * a ring/underline in a tone (e.g. "on request" over a "closed" fill); {@code icon} a glyph token
 * drawn beside the value; {@code tooltip} a text shown on hover/focus and read with the cell;
 * {@code disabled} a cell that does not exist (31 February) — never selected nor edited; {@code
 * past} a greyed cell (a day already gone) — shown, not edited.
 */
@Builder
@Experimental("matrix grid (since 3.0)")
public record MatrixCell(
    String value,
    String tone,
    boolean link,
    String mark,
    String icon,
    String tooltip,
    boolean disabled,
    boolean past) {

  public MatrixCell(String value, String tone, boolean link) {
    this(value, tone, link, null, null, null, false, false);
  }

  public static MatrixCell of(Object value) {
    return new MatrixCell(value == null ? "" : String.valueOf(value), null, false);
  }

  /** A cell that does not exist in the grid's shape (a day a month does not have). */
  public static MatrixCell none() {
    return new MatrixCell("", null, false, null, null, null, true, false);
  }
}
