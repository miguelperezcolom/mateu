package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * The cells selected in a {@link MatrixGrid}, as the request carries them: the {@code _selection}
 * parameter of a selection action, else the page's {@code <gridId>_selection} state. Each entry is
 * a {@link Cell} (rowId, columnId), rows in display order, columns in column order.
 */
@Experimental("matrix grid wave 2 (since 3.0)")
public final class MatrixSelection {

  /** One selected cell. */
  public record Cell(String rowId, String columnId) {}

  private MatrixSelection() {}

  /** The state key the selection of grid {@code gridId} travels under. */
  public static String stateKey(String gridId) {
    return gridId + "_selection";
  }

  public static List<Cell> from(HttpRequest httpRequest, String gridId) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    if (rq == null) {
      return List.of();
    }
    Object raw = null;
    if (rq.parameters() != null) {
      raw = rq.parameters().get("_selection");
      if (raw == null && rq.parameters().get("initiatorState") instanceof Map<?, ?> initiator) {
        raw = initiator.get(stateKey(gridId));
      }
    }
    if (raw == null && rq.componentState() != null) {
      raw = rq.componentState().get(stateKey(gridId));
    }
    return cellsOf(raw);
  }

  /**
   * A parameter the selection action declared ({@link MatrixSelectionAction#parameters}), as text;
   * null when the request does not carry it.
   */
  public static String parameter(HttpRequest httpRequest, String name) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    if (rq == null || rq.parameters() == null) {
      return null;
    }
    var value = rq.parameters().get(name);
    return value == null ? null : String.valueOf(value);
  }

  /** Reads a selection value ({@code [{rowId, columnIds: [...]}]}) into cells. */
  public static List<Cell> cellsOf(Object raw) {
    var out = new ArrayList<Cell>();
    if (raw instanceof List<?> entries) {
      for (var entry : entries) {
        if (entry instanceof Map<?, ?> map
            && map.get("rowId") != null
            && map.get("columnIds") instanceof List<?> columns) {
          for (var column : columns) {
            if (column != null) {
              out.add(new Cell(String.valueOf(map.get("rowId")), String.valueOf(column)));
            }
          }
        }
      }
    }
    return out;
  }

  /**
   * The selected days of a {@link MatrixGrid#monthDayStrip}: rows {@code yyyy-MM} by columns {@code
   * dN}. Cells that are not a day of a month are left out.
   */
  public static List<LocalDate> dates(HttpRequest httpRequest, String gridId) {
    var out = new ArrayList<LocalDate>();
    for (var cell : from(httpRequest, gridId)) {
      try {
        var month = YearMonth.parse(cell.rowId());
        if (!cell.columnId().startsWith("d")) {
          continue;
        }
        var day = Integer.parseInt(cell.columnId().substring(1));
        if (day >= 1 && day <= month.lengthOfMonth()) {
          out.add(month.atDay(day));
        }
      } catch (RuntimeException ignored) {
        // not a strip cell
      }
    }
    return out;
  }
}
