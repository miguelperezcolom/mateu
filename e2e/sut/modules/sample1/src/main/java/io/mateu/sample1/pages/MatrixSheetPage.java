package io.mateu.sample1.pages;

import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.MatrixCell;
import io.mateu.uidl.data.MatrixColumn;
import io.mateu.uidl.data.MatrixEditMode;
import io.mateu.uidl.data.MatrixEditor;
import io.mateu.uidl.data.MatrixEdits;
import io.mateu.uidl.data.MatrixGrid;
import io.mateu.uidl.data.MatrixRow;
import io.mateu.uidl.data.MatrixSection;
import io.mateu.uidl.data.MatrixSelectionMode;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.Form;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The editable spreadsheet grid (wave 2, §9): rates by room × board as rows with frozen attribute
 * columns, a row filter, typed column editors, batch edits and "Add rate plan", which adds a column
 * and keeps the edits already typed (the page holds them in a field named like the grid's edits key).
 */
@UI("/matrix-sheet")
@Title("Rates")
public class MatrixSheetPage implements ComponentTreeSupplier {

  /** How many rate plans the user added (page state, round-tripped). */
  @Hidden public int addedPlans = 0;

  /** The grid's batch edits, kept across re-renders until Save. */
  @Hidden public Map<String, Object> rates_edits;

  /** What Save stored, by "rowId|columnId" — the SUT has no database. */
  static final Map<String, String> SAVED = new java.util.concurrent.ConcurrentHashMap<>();

  private static Map<String, String> attributes(String code, String board) {
    var a = new LinkedHashMap<String, String>();
    a.put("code", code);
    a.put("board", board);
    return a;
  }

  private MatrixRow row(String id, String label, String code, String board, String bar) {
    var cells = new ArrayList<MatrixCell>();
    cells.add(MatrixCell.of(SAVED.getOrDefault(id + "|bar", bar)));
    cells.add(MatrixCell.of(SAVED.getOrDefault(id + "|note", "")));
    for (int i = 1; i <= addedPlans; i++) {
      cells.add(MatrixCell.of(SAVED.getOrDefault(id + "|plan" + i, "")));
    }
    return MatrixRow.builder()
        .id(id)
        .label(label)
        .editable(true)
        .attributes(attributes(code, board))
        .cells(cells)
        .build();
  }

  @Override
  public String style() {
    return null;
  }

  @Override
  public Component component(HttpRequest httpRequest) {
    var number = MatrixEditor.builder().type("number").min(0d).step(0.5).build();
    var columns = new ArrayList<MatrixColumn>();
    columns.add(MatrixColumn.builder().id("bar").label("BAR").editor(number).build());
    columns.add(MatrixColumn.builder().id("note").label("Note").editor(MatrixEditor.text()).build());
    for (int i = 1; i <= addedPlans; i++) {
      columns.add(MatrixColumn.builder().id("plan" + i).label("Plan " + i).editor(number).build());
    }
    return Form.builder()
        .title("Rates")
        .toolbar(List.of(new Button("Save", "save")))
        .content(
            List.of(
                MatrixGrid.builder()
                    .id("rates")
                    .rowHeaderLabel("Room")
                    .editMode(MatrixEditMode.batch)
                    .selection(MatrixSelectionMode.range)
                    .rowFilter(true)
                    .addColumnActionId("addRatePlan")
                    .addColumnLabel("Add rate plan")
                    .attributeColumns(
                        List.of(new MatrixColumn("code", "Code"), new MatrixColumn("board", "Board")))
                    .columns(columns)
                    .sections(
                        List.of(
                            MatrixSection.builder()
                                .rows(
                                    List.of(
                                        row("dbl-bb", "Double", "DBL", "BB", "120.00"),
                                        row("dbl-hb", "Double", "DBL", "HB", "150.00"),
                                        row("sgl-bb", "Single", "SGL", "BB", "90.00"),
                                        row("ste-bb", "Suite", "STE", "BB", "300.00")))
                                .build()))
                    .build()))
        .build();
  }

  public Object addRatePlan() {
    addedPlans++;
    return this;
  }

  public Object save(HttpRequest httpRequest) {
    var edits = MatrixEdits.from(httpRequest, "rates");
    edits.forEach(e -> SAVED.put(e.rowId() + "|" + e.columnId(), e.value()));
    rates_edits = null;
    return List.of(this, new Message("Saved " + edits.size() + " rates"));
  }
}
