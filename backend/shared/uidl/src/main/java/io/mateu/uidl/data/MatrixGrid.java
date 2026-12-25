package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Function;
import lombok.Builder;

/**
 * A MATRIX of values by column — typically metrics or types (rows) by dates (columns), the shape of
 * an availability or forecast grid. Rows are grouped in collapsible {@link MatrixSection}s; a
 * section with a blank title puts its rows at the top level.
 *
 * <p>A cell marked {@code link} dispatches {@code cellActionId} on click; a cell of an {@code
 * editable} row can be edited in place and commits through {@code editActionId}. Both receive
 * {@code { "_rowId", "_columnId", "_value" }} as parameters, so an {@code @Action} method reads
 * which cell it was from the request.
 *
 * <p>Wave 2 (all {@code @Experimental}): {@code selection} lets the user select cells (see {@link
 * MatrixSelectionMode}) — the selection travels as {@code <id>_selection} and with every {@code
 * selectionActions} bulk action ({@link MatrixSelection#from}); {@code selectionActionId} runs on
 * every change. {@code editMode} {@code batch} keeps edits in the page's state until its Save
 * ({@link MatrixEdits#from}); {@code toneRules} re-tone cells as the user types; {@code legend}
 * explains fills and marks; {@code rowFilter} shows a filter box over the rows' labels and
 * attributes, {@code attributeColumns} frozen columns showing them; {@code addColumnActionId} a "+"
 * column header (labelled {@code addColumnLabel}). {@link #monthDayStrip} builds a month × day
 * strip.
 *
 * <p>Since 3.4 (both {@code @Experimental}): {@code layers} give every cell several values (its
 * {@link MatrixCell#values()}); the user picks the layers shown in the grid's toolbar, without a
 * round trip — one shows in the cells, several expand each row into one sub-row per layer — and the
 * choice is remembered per grid. An edit says which layer changed: {@code _layer} in an immediate
 * edit's parameters, {@code <gridId>_edits_<layerId>} in batch mode ({@link
 * MatrixEdits#from(HttpRequest, String, String)}). {@code windowActionId} draws « / » to page the
 * date window: the action runs with {@code _direction} and {@code _windowStart} (this grid's {@code
 * windowStart}) — read them with {@link MatrixWindow} — and answers with the page for the new
 * window; {@code windowLabel} is shown between the arrows.
 */
@Builder(toBuilder = true)
@Experimental("matrix grid (since 3.0)")
public record MatrixGrid(
    String id,
    String rowHeaderLabel,
    List<MatrixColumn> columns,
    List<MatrixSection> sections,
    String cellActionId,
    String editActionId,
    String style,
    String cssClasses,
    MatrixSelectionMode selection,
    List<MatrixSelectionAction> selectionActions,
    String selectionActionId,
    MatrixEditMode editMode,
    List<MatrixToneRule> toneRules,
    List<MatrixLegendItem> legend,
    boolean rowFilter,
    List<MatrixColumn> attributeColumns,
    String addColumnActionId,
    String addColumnLabel,
    List<MatrixLayer> layers,
    String windowActionId,
    String windowStart,
    String windowLabel)
    implements Component {

  public MatrixGrid(
      String id,
      String rowHeaderLabel,
      List<MatrixColumn> columns,
      List<MatrixSection> sections,
      String cellActionId,
      String editActionId,
      String style,
      String cssClasses,
      MatrixSelectionMode selection,
      List<MatrixSelectionAction> selectionActions,
      String selectionActionId,
      MatrixEditMode editMode,
      List<MatrixToneRule> toneRules,
      List<MatrixLegendItem> legend,
      boolean rowFilter,
      List<MatrixColumn> attributeColumns,
      String addColumnActionId,
      String addColumnLabel) {
    this(
        id,
        rowHeaderLabel,
        columns,
        sections,
        cellActionId,
        editActionId,
        style,
        cssClasses,
        selection,
        selectionActions,
        selectionActionId,
        editMode,
        toneRules,
        legend,
        rowFilter,
        attributeColumns,
        addColumnActionId,
        addColumnLabel,
        null,
        null,
        null,
        null);
  }

  public MatrixGrid(
      String id,
      String rowHeaderLabel,
      List<MatrixColumn> columns,
      List<MatrixSection> sections,
      String cellActionId,
      String editActionId,
      String style,
      String cssClasses) {
    this(
        id,
        rowHeaderLabel,
        columns,
        sections,
        cellActionId,
        editActionId,
        style,
        cssClasses,
        null,
        null,
        null,
        null,
        null,
        null,
        false,
        null,
        null,
        null);
  }

  /** Column id of a day of the month in a {@link #monthDayStrip}: {@code d1} … {@code d31}. */
  public static String dayColumnId(int dayOfMonth) {
    return "d" + dayOfMonth;
  }

  /** Row id of a month in a {@link #monthDayStrip}: {@code 2026-05}. */
  public static String monthRowId(YearMonth month) {
    return month.toString();
  }

  /**
   * A month × day strip: one row per month from {@code from} to {@code to} (both included), 31 day
   * columns ({@code d1}…{@code d31}); the days a month does not have are disabled cells. Each real
   * day's cell comes from {@code cellOf}. Selection is {@code rowRange} (a date range across
   * months) — set the other attributes with {@code toBuilder()}.
   */
  public static MatrixGrid monthDayStrip(
      String id, YearMonth from, YearMonth to, Function<LocalDate, MatrixCell> cellOf) {
    return monthDayStrip(id, from, to, cellOf, Locale.ENGLISH);
  }

  /**
   * {@link #monthDayStrip(String, YearMonth, YearMonth, Function)} with month names in {@code
   * locale}.
   */
  public static MatrixGrid monthDayStrip(
      String id,
      YearMonth from,
      YearMonth to,
      Function<LocalDate, MatrixCell> cellOf,
      Locale locale) {
    var columns = new ArrayList<MatrixColumn>();
    for (int d = 1; d <= 31; d++) {
      columns.add(new MatrixColumn(dayColumnId(d), String.valueOf(d)));
    }
    var rows = new ArrayList<MatrixRow>();
    for (var m = from; !m.isAfter(to); m = m.plusMonths(1)) {
      var cells = new ArrayList<MatrixCell>();
      for (int d = 1; d <= 31; d++) {
        if (d > m.lengthOfMonth()) {
          cells.add(MatrixCell.none());
        } else {
          var cell = cellOf.apply(m.atDay(d));
          cells.add(cell == null ? MatrixCell.of("") : cell);
        }
      }
      var name = m.getMonth().getDisplayName(TextStyle.FULL, locale);
      name = name.substring(0, 1).toUpperCase(locale) + name.substring(1);
      rows.add(new MatrixRow(monthRowId(m), name + " " + m.getYear(), cells, false, false));
    }
    return new MatrixGrid(
        id,
        null,
        columns,
        List.of(new MatrixSection("months", null, false, rows)),
        null,
        null,
        null,
        null,
        MatrixSelectionMode.rowRange,
        null,
        null,
        null,
        null,
        null,
        false,
        null,
        null,
        null);
  }
}
