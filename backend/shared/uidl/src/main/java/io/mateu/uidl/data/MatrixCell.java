package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import java.util.LinkedHashMap;
import java.util.Map;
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
 *
 * <p>Since 3.4: {@code values} holds the cell's value in each of the grid's {@link MatrixLayer}s,
 * by layer id; {@code value} stays the value of the FIRST layer when {@code values} does not name
 * it.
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
    boolean past,
    Map<String, String> values) {

  public MatrixCell(String value, String tone, boolean link) {
    this(value, tone, link, null, null, null, false, false, null);
  }

  public MatrixCell(
      String value,
      String tone,
      boolean link,
      String mark,
      String icon,
      String tooltip,
      boolean disabled,
      boolean past) {
    this(value, tone, link, mark, icon, tooltip, disabled, past, null);
  }

  /**
   * A cell with one value per layer ({@code layerId → value}, in the grid's layer order or any);
   * numbers and other objects are written as text, nulls left out.
   */
  public static MatrixCell ofLayers(Map<String, ?> values) {
    var out = new LinkedHashMap<String, String>();
    if (values != null) {
      values.forEach(
          (k, v) -> {
            if (k != null && v != null) {
              out.put(k, String.valueOf(v));
            }
          });
    }
    return new MatrixCell("", null, false, null, null, null, false, false, out);
  }

  public static MatrixCell of(Object value) {
    return new MatrixCell(value == null ? "" : String.valueOf(value), null, false);
  }

  /** A cell that does not exist in the grid's shape (a day a month does not have). */
  public static MatrixCell none() {
    return new MatrixCell("", null, false, null, null, null, true, false, null);
  }
}
