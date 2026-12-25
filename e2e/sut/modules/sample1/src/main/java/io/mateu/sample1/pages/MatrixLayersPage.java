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
import io.mateu.uidl.data.MatrixLayer;
import io.mateu.uidl.data.MatrixRow;
import io.mateu.uidl.data.MatrixSection;
import io.mateu.uidl.data.MatrixWindow;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.Form;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Room types × days with four LAYERS per cell — Allotment, Sold, Available and Rate. The toggles
 * above the grid pick the layers shown, in the browser: one layer fills the cells, several give
 * each room type one sub-row per layer. Allotment and Rate are editable; Save reads each layer's
 * edits ({@code MatrixEdits.from(rq, "stock", layerId)}). « and » page the seven-day window: the
 * action moves {@code from} and answers with the page.
 */
@UI("/matrix-layers")
@Title("Stock")
public class MatrixLayersPage implements ComponentTreeSupplier {

  static final List<String[]> ROOM_TYPES =
      List.of(
          new String[] {"dbl", "Double room", "12", "110"},
          new String[] {"twn", "Twin room", "8", "105"},
          new String[] {"ste", "Suite", "3", "240"});

  /** What Save stored, by "layer|row|day" — the sample has no database. */
  static final Map<String, String> SAVED = new ConcurrentHashMap<>();

  /** The first day of the window (page state). */
  String from = "2026-05-11";

  private static int sold(String type, LocalDate day) {
    return Math.abs((type.hashCode() + day.getDayOfYear() * 7) % 5);
  }

  private static String saved(String layer, String row, LocalDate day, Object fallback) {
    return SAVED.getOrDefault(layer + "|" + row + "|" + day, String.valueOf(fallback));
  }

  @Override
  public String style() {
    return null;
  }

  @Override
  public Component component(HttpRequest httpRequest) {
    var start = LocalDate.parse(from);
    var days = new ArrayList<LocalDate>();
    for (int i = 0; i < 7; i++) {
      days.add(start.plusDays(i));
    }
    var columns =
        days.stream()
            .map(
                d ->
                    new MatrixColumn(
                        d.toString(),
                        d.getDayOfWeek().toString().substring(0, 3)
                            + " "
                            + d.getDayOfMonth(),
                        d.getMonth().toString().charAt(0)
                            + d.getMonth().toString().substring(1).toLowerCase()
                            + " "
                            + d.getYear(),
                        null))
            .toList();
    var rows = new ArrayList<MatrixRow>();
    for (var type : ROOM_TYPES) {
      var cells = new ArrayList<MatrixCell>();
      for (var day : days) {
        var allotment = Integer.parseInt(saved("allotment", type[0], day, type[2]));
        var sold = Math.min(allotment, sold(type[0], day));
        var values = new LinkedHashMap<String, Object>();
        values.put("allotment", allotment);
        values.put("sold", sold);
        values.put("available", allotment - sold);
        values.put("rate", saved("rate", type[0], day, type[3] + ".00"));
        cells.add(MatrixCell.ofLayers(values));
      }
      rows.add(MatrixRow.builder().id(type[0]).label(type[1]).editable(true).cells(cells).build());
    }
    var grid =
        MatrixGrid.builder()
            .id("stock")
            .rowHeaderLabel("Room type")
            .editMode(MatrixEditMode.batch)
            .layers(
                List.of(
                    MatrixLayer.builder()
                        .id("allotment")
                        .label("Allotment")
                        .editable(true)
                        .editor(MatrixEditor.integer(0, null))
                        .build(),
                    new MatrixLayer("sold", "Sold"),
                    MatrixLayer.builder().id("available").label("Available").hidden(true).build(),
                    MatrixLayer.builder()
                        .id("rate")
                        .label("Rate")
                        .editable(true)
                        .hidden(true)
                        .editor(MatrixEditor.builder().type("number").min(0d).build())
                        .build()))
            .windowActionId("moveWindow")
            .windowStart(from)
            .windowLabel(days.get(0) + " – " + days.get(days.size() - 1))
            .columns(columns)
            .sections(List.of(MatrixSection.builder().rows(rows).build()))
            .build();
    return Form.builder()
        .title("Stock")
        .toolbar(List.of(new Button("Save", "save")))
        .content(List.of(grid))
        .build();
  }

  public Object moveWindow(HttpRequest httpRequest) {
    from = LocalDate.parse(from).plusWeeks(MatrixWindow.step(httpRequest)).toString();
    return this;
  }

  public Object save(HttpRequest httpRequest) {
    int count = 0;
    for (var layer : List.of("allotment", "rate")) {
      for (var e : MatrixEdits.from(httpRequest, "stock", layer)) {
        SAVED.put(layer + "|" + e.rowId() + "|" + e.columnId(), e.value());
        count++;
      }
    }
    // the page stops sending them, those of other weeks and hidden layers too
    return List.of(
        this,
        MatrixEdits.accepted(httpRequest, "stock"),
        new Message("Saved " + count + " cells"));
  }
}
