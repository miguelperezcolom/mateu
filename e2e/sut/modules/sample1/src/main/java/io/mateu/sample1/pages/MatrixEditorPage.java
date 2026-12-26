package io.mateu.sample1.pages;

import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.MatrixCell;
import io.mateu.uidl.data.MatrixColumn;
import io.mateu.uidl.data.MatrixEditMode;
import io.mateu.uidl.data.MatrixEditor;
import io.mateu.uidl.data.MatrixEdits;
import io.mateu.uidl.data.MatrixGrid;
import io.mateu.uidl.data.MatrixLegendItem;
import io.mateu.uidl.data.MatrixRow;
import io.mateu.uidl.data.MatrixSection;
import io.mateu.uidl.data.MatrixSelection;
import io.mateu.uidl.data.MatrixSelectionAction;
import io.mateu.uidl.data.MatrixSelectionMode;
import io.mateu.uidl.data.MatrixToneRule;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.Form;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

/**
 * The matrix editor (wave 2, §7): room types with shaded sub-rows, typed editors, a past day,
 * marks, tooltips, a live tone rule (a negative overbooking turns red before saving) and batch edits
 * that travel with the page's single Save. Save echoes what it received.
 */
@UI("/matrix-editor")
@Title("Allotment")
public class MatrixEditorPage implements ComponentTreeSupplier {

  static final List<String> DAYS = List.of("2026-05-11", "2026-05-12", "2026-05-13", "2026-05-14", "2026-05-15");
  static final List<String> LABELS = List.of("Mon 11", "Tue 12", "Wed 13", "Thu 14", "Fri 15");

  /** What Save stored, by "rowId|columnId" — the SUT has no database. */
  static final java.util.Map<String, String> SAVED = new java.util.concurrent.ConcurrentHashMap<>();

  private static List<MatrixCell> cells(int... values) {
    var out = new ArrayList<MatrixCell>();
    for (var v : values) {
      out.add(MatrixCell.of(v));
    }
    return out;
  }

  /** The row with what Save stored laid over its cells. */
  private static MatrixRow withSaved(MatrixRow row) {
    var cells = new ArrayList<MatrixCell>(row.cells());
    for (int i = 0; i < DAYS.size() && i < cells.size(); i++) {
      var saved = SAVED.get(row.id() + "|" + DAYS.get(i));
      if (saved != null) {
        cells.set(i, MatrixCell.builder().value(saved).mark(cells.get(i).mark()).tooltip(cells.get(i).tooltip()).build());
      }
    }
    return MatrixRow.builder().id(row.id()).label(row.label()).editable(row.editable()).editor(row.editor()).cells(cells).build();
  }

  private static MatrixRow roomType(String id, String label, int base) {
    var allotment = cells(base, base, base, base - 2, base - 2);
    allotment.set(
        2,
        MatrixCell.builder()
            .value(String.valueOf(base))
            .mark("info")
            .tooltip("Changed by the hotel on 2 May")
            .build());
    return MatrixRow.builder()
        .id(id)
        .label(label)
        .emphasis(true)
        .cells(cells(base, base, base, base - 2, base - 2))
        .children(
            java.util.stream.Stream.of(
                MatrixRow.builder()
                    .id(id + "-allot")
                    .label("Allotment")
                    .editable(true)
                    .editor(MatrixEditor.integer(0, null))
                    .cells(allotment)
                    .build(),
                MatrixRow.builder()
                    .id(id + "-release")
                    .label("Release (days)")
                    .editable(true)
                    .editor(MatrixEditor.integer(0, 30))
                    .cells(cells(7, 7, 7, 3, 3))
                    .build(),
                MatrixRow.builder()
                    .id(id + "-over")
                    .label("Overbooking")
                    .editable(true)
                    .editor(MatrixEditor.integer())
                    .cells(cells(0, 1, 1, 0, 2))
                    .build())
                .map(MatrixEditorPage::withSaved)
                .toList())
        .build();
  }

  @Override
  public String style() {
    return null;
  }

  @Override
  public Component component(HttpRequest httpRequest) {
    var columns = new ArrayList<MatrixColumn>();
    for (int i = 0; i < DAYS.size(); i++) {
      columns.add(
          MatrixColumn.builder()
              .id(DAYS.get(i))
              .label(LABELS.get(i))
              .group("May 2026")
              .past(i == 0)
              .build());
    }
    return Form.builder()
        .title("Allotment")
        .toolbar(List.of(new Button("Save", "save")))
        .content(
            List.of(
                MatrixGrid.builder()
                    .id("allotment")
                    .rowHeaderLabel("Room type")
                    .editMode(MatrixEditMode.batch)
                    .selection(MatrixSelectionMode.range)
                    .selectionActions(
                        List.of(new MatrixSelectionAction("closeSales", "Close sales")))
                    .toneRules(
                        List.of(
                            new MatrixToneRule("value < 0", "danger"),
                            new MatrixToneRule("value === 0", "warning")))
                    .legend(
                        List.of(
                            MatrixLegendItem.fill("Overbooked", "danger"),
                            MatrixLegendItem.mark("Changed by the hotel", "info")))
                    .columns(columns)
                    .sections(
                        List.of(
                            MatrixSection.builder()
                                .id("rooms")
                                .title("Rooms")
                                .header("Contract 2026 · net rates")
                                .rows(
                                    List.of(
                                        roomType("dbl", "Double room", 10),
                                        roomType("sgl", "Single room", 6)))
                                .build()))
                    .build()))
        .build();
  }

  public Object save(HttpRequest httpRequest) {
    var edits = MatrixEdits.from(httpRequest, "allotment");
    edits.forEach(e -> SAVED.put(e.rowId() + "|" + e.columnId(), e.value()));
    return List.of(this, MatrixEdits.accepted(httpRequest, "allotment"), new Message(
        "Saved "
            + edits.size()
            + ": "
            + edits.stream()
                .map(e -> e.rowId() + "@" + e.columnId() + "=" + e.value())
                .collect(Collectors.joining(", "))));
  }

  public Message closeSales(HttpRequest httpRequest) {
    return new Message(
        "Close sales: " + MatrixSelection.from(httpRequest, "allotment").size() + " cells");
  }
}
