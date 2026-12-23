package io.mateu.core.application;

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
import io.mateu.uidl.data.MatrixLegendItem;
import io.mateu.uidl.data.MatrixRow;
import io.mateu.uidl.data.MatrixSection;
import io.mateu.uidl.data.MatrixSelection;
import io.mateu.uidl.data.MatrixSelectionAction;
import io.mateu.uidl.data.MatrixSelectionMode;
import io.mateu.uidl.data.MatrixToneRule;
import io.mateu.uidl.data.MatrixWindow;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.ConfirmationTexts;
import io.mateu.uidl.fluent.Form;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Wave 2 (date matrices) conformance fixtures — {@code matrix-selection} (a month × day strip),
 * {@code matrix-editor} (sub-rows, editors, tone rules, batch edits) and {@code matrix-spreadsheet}
 * (row filter, attribute columns, add column). Each port implements the same screens: .NET {@code
 * WireFixtures}, Python {@code test_wire_conformance.py}, TypeScript {@code fixtures.ts}. Dates are
 * fixed: nothing here depends on today.
 */
public final class MatrixConformanceFixtures {

  private MatrixConformanceFixtures() {}

  /**
   * A cell of the strip: past before 4 May, closed 10–14 May, on request 20 May, an event 1 June.
   */
  static MatrixCell stripCell(LocalDate day) {
    // the strip declares no layers: these values must not travel
    var builder = MatrixCell.builder().value("").values(java.util.Map.of("cost", "LEAK"));
    if (day.isBefore(LocalDate.of(2026, 5, 4))) {
      return builder.past(true).build();
    }
    var weekend =
        day.getDayOfWeek() == DayOfWeek.SATURDAY || day.getDayOfWeek() == DayOfWeek.SUNDAY;
    if (!day.isBefore(LocalDate.of(2026, 5, 10)) && !day.isAfter(LocalDate.of(2026, 5, 14))) {
      builder.tone("danger").tooltip("Closed");
    } else if (weekend) {
      builder.tone("neutral");
    }
    if (day.equals(LocalDate.of(2026, 5, 20))) {
      builder.mark("warning").tooltip("On request");
    }
    if (day.equals(LocalDate.of(2026, 6, 1))) {
      builder.icon("star").tooltip("Trade fair");
    }
    return builder.build();
  }

  @SuppressWarnings("unused")
  @UI("/conformance/matrix-selection")
  @Title("Inventory")
  public static class InventoryStripPage implements ComponentTreeSupplier {

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      var strip =
          MatrixGrid.monthDayStrip(
                  "inventory",
                  YearMonth.of(2026, 5),
                  YearMonth.of(2026, 6),
                  MatrixConformanceFixtures::stripCell)
              .toBuilder()
              .rowHeaderLabel("Month")
              .legend(
                  List.of(
                      MatrixLegendItem.fill("Closed", "danger"),
                      MatrixLegendItem.fill("Weekend", "neutral"),
                      MatrixLegendItem.mark("On request", "warning")))
              .selectionActions(
                  List.of(
                      MatrixSelectionAction.builder()
                          .actionId("stopSell")
                          .label("Stop sell")
                          .icon("lock")
                          .confirmation(
                              ConfirmationTexts.builder()
                                  .message("Close sales on {count} days?")
                                  .confirmationText("Stop sell")
                                  .build())
                          .build(),
                      new MatrixSelectionAction("openSell", "Open sell"),
                      MatrixSelectionAction.builder()
                          .actionId("moveToSeason")
                          .label("High season")
                          .parameters(Map.of("season", "high"))
                          .group("Season")
                          .build(),
                      MatrixSelectionAction.builder()
                          .actionId("moveToSeason")
                          .label("Low season")
                          .parameters(Map.of("season", "low"))
                          .group("Season")
                          .build()))
              .build();
      return Form.builder().title("Inventory").content(List.of(strip)).build();
    }

    @io.mateu.uidl.annotations.Action
    public Message stopSell(HttpRequest httpRequest) {
      var days = MatrixSelection.dates(httpRequest, "inventory");
      if (days.isEmpty()) {
        return new Message("Nothing selected");
      }
      return new Message(
          "Stop sell: " + days.size() + " days, " + days.get(0) + " to " + days.getLast());
    }

    @io.mateu.uidl.annotations.Action
    public Message openSell(HttpRequest httpRequest) {
      return new Message("Open sell: " + MatrixSelection.from(httpRequest, "inventory").size());
    }

    @io.mateu.uidl.annotations.Action
    public Message moveToSeason(HttpRequest httpRequest) {
      return new Message(
          "Season "
              + MatrixSelection.parameter(httpRequest, "season")
              + ": "
              + MatrixSelection.dates(httpRequest, "inventory").size()
              + " days");
    }
  }

  private static MatrixRow subRow(
      String id, String label, boolean editable, MatrixEditor editor, List<MatrixCell> cells) {
    return MatrixRow.builder()
        .id(id)
        .label(label)
        .editable(editable)
        .editor(editor)
        .cells(cells)
        .build();
  }

  @SuppressWarnings("unused")
  @UI("/conformance/matrix-editor")
  @Title("Allotment")
  public static class AllotmentPage implements ComponentTreeSupplier {

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      var grid =
          MatrixGrid.builder()
              .id("allotment")
              .rowHeaderLabel("Room type")
              .editMode(MatrixEditMode.batch)
              .selection(MatrixSelectionMode.range)
              .selectionActions(List.of(new MatrixSelectionAction("closeSales", "Close sales")))
              .toneRules(
                  List.of(
                      new MatrixToneRule("value < 0", "danger"),
                      new MatrixToneRule("value === 0", "warning")))
              .legend(
                  List.of(
                      MatrixLegendItem.fill("Overbooked", "danger"),
                      MatrixLegendItem.mark("Changed by the hotel", "info")))
              .columns(
                  List.of(
                      MatrixColumn.builder()
                          .id("2026-05-11")
                          .label("Mon 11")
                          .group("May 2026")
                          .past(true)
                          .build(),
                      new MatrixColumn("2026-05-12", "Tue 12", "May 2026", null),
                      new MatrixColumn("2026-05-13", "Wed 13", "May 2026", null),
                      new MatrixColumn("2026-05-14", "Thu 14", "May 2026", null)))
              .sections(
                  List.of(
                      MatrixSection.builder()
                          .id("rooms")
                          .title("Rooms")
                          .header("Contract 2026 · net rates")
                          .rows(
                              List.of(
                                  MatrixRow.builder()
                                      .id("dbl")
                                      .label("Double room")
                                      .emphasis(true)
                                      .cells(
                                          List.of(
                                              MatrixCell.of(10),
                                              MatrixCell.of(10),
                                              MatrixCell.of(8),
                                              MatrixCell.of(8)))
                                      .children(
                                          List.of(
                                              subRow(
                                                  "dbl-allot",
                                                  "Allotment",
                                                  true,
                                                  MatrixEditor.integer(0, null),
                                                  List.of(
                                                      MatrixCell.of(10),
                                                      MatrixCell.of(10),
                                                      MatrixCell.builder()
                                                          .value("8")
                                                          .mark("info")
                                                          .tooltip("Changed by the hotel on 2 May")
                                                          .build(),
                                                      MatrixCell.of(8))),
                                              subRow(
                                                  "dbl-release",
                                                  "Release (days)",
                                                  true,
                                                  MatrixEditor.integer(0, 30),
                                                  List.of(
                                                      MatrixCell.of(7),
                                                      MatrixCell.of(7),
                                                      MatrixCell.of(7),
                                                      MatrixCell.of(3))),
                                              subRow(
                                                  "dbl-free",
                                                  "Free",
                                                  false,
                                                  null,
                                                  List.of(
                                                      MatrixCell.of(2),
                                                      MatrixCell.of(0),
                                                      MatrixCell.builder()
                                                          .value("-1")
                                                          .tone("danger")
                                                          .tooltip("One room overbooked")
                                                          .build(),
                                                      MatrixCell.of(3)))))
                                      .build()))
                          .build()))
              .build();
      return Form.builder()
          .title("Allotment")
          .toolbar(List.of(new Button("Save", "save")))
          .content(List.of(grid))
          .build();
    }

    @io.mateu.uidl.annotations.Action
    public Message save(HttpRequest httpRequest) {
      var edits = MatrixEdits.from(httpRequest, "allotment");
      return new Message(
          "Saved "
              + edits.size()
              + ": "
              + edits.stream()
                  .map(e -> e.rowId() + "@" + e.columnId() + "=" + e.value())
                  .collect(Collectors.joining(", ")));
    }

    @io.mateu.uidl.annotations.Action
    public Message closeSales(HttpRequest httpRequest) {
      return new Message("Closed " + MatrixSelection.from(httpRequest, "allotment").size());
    }
  }

  private static java.util.Map<String, String> attributes(String code, String board) {
    var attributes = new java.util.LinkedHashMap<String, String>();
    attributes.put("code", code);
    attributes.put("board", board);
    return attributes;
  }

  private static MatrixRow rateRow(String id, String label, String code, String board, String bar) {
    return MatrixRow.builder()
        .id(id)
        .label(label)
        .editable(true)
        .attributes(attributes(code, board))
        .cells(List.of(MatrixCell.of(bar), MatrixCell.of("")))
        .build();
  }

  @SuppressWarnings("unused")
  @UI("/conformance/matrix-spreadsheet")
  @Title("Rates")
  public static class RatesSheetPage implements ComponentTreeSupplier {

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      var grid =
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
              .columns(
                  List.of(
                      MatrixColumn.builder()
                          .id("bar")
                          .label("BAR")
                          .editor(MatrixEditor.builder().type("number").min(0d).step(0.5).build())
                          .build(),
                      MatrixColumn.builder()
                          .id("note")
                          .label("Note")
                          .editor(MatrixEditor.text())
                          .build()))
              .sections(
                  List.of(
                      MatrixSection.builder()
                          .rows(
                              List.of(
                                  rateRow("dbl-bb", "Double", "DBL", "BB", "120.00"),
                                  rateRow("dbl-hb", "Double", "DBL", "HB", "150.00"),
                                  rateRow("sgl-bb", "Single", "SGL", "BB", "90.00")))
                          .build()))
              .build();
      return Form.builder()
          .title("Rates")
          .toolbar(List.of(new Button("Save", "save")))
          .content(List.of(grid))
          .build();
    }

    @io.mateu.uidl.annotations.Action
    public Message save(HttpRequest httpRequest) {
      return new Message("Saved " + MatrixEdits.from(httpRequest, "rates").size());
    }

    @io.mateu.uidl.annotations.Action
    public Message addRatePlan(HttpRequest httpRequest) {
      return new Message("Add rate plan");
    }
  }

  /** A cell with its value in each layer: allotment, sold, available, rate (in that order). */
  static MatrixCell stockCell(int allotment, int sold, String rate) {
    var values = new java.util.LinkedHashMap<String, Object>();
    values.put("allotment", allotment);
    values.put("sold", sold);
    values.put("available", allotment - sold);
    values.put("rate", rate);
    // no layer declares it: it must not travel
    values.put("cost", "LEAK");
    return MatrixCell.ofLayers(values);
  }

  /**
   * Layers and window paging (3.4): every cell holds four values; the user picks the layers shown.
   * Allotment and Rate are editable, Available and Rate start hidden; « / » page the date window.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/matrix-layers")
  @Title("Stock")
  public static class StockLayersPage implements ComponentTreeSupplier {

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      var single = new java.util.LinkedHashMap<String, String>();
      single.put("sold", "2");
      single.put("available", "2");
      single.put("rate", "80.00");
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
              .windowStart("2026-05-11")
              .windowLabel("11–13 May 2026")
              .columns(
                  List.of(
                      new MatrixColumn("2026-05-11", "Mon 11", "May 2026", null),
                      new MatrixColumn("2026-05-12", "Tue 12", "May 2026", null),
                      new MatrixColumn("2026-05-13", "Wed 13", "May 2026", null)))
              .sections(
                  List.of(
                      MatrixSection.builder()
                          .rows(
                              List.of(
                                  MatrixRow.builder()
                                      .id("dbl")
                                      .label("Double room")
                                      .editable(true)
                                      .cells(
                                          List.of(
                                              stockCell(10, 6, "120.00"),
                                              stockCell(10, 8, "120.00"),
                                              stockCell(8, 8, "135.00")))
                                      .build(),
                                  MatrixRow.builder()
                                      .id("sgl")
                                      .label("Single room")
                                      .editable(true)
                                      .cells(
                                          List.of(
                                              // the plain value is the first layer's (allotment)
                                              MatrixCell.builder()
                                                  .value("4")
                                                  .values(single)
                                                  .build(),
                                              stockCell(4, 1, "80.00"),
                                              stockCell(4, 0, "80.00")))
                                      .build()))
                          .build()))
              .build();
      return Form.builder()
          .title("Stock")
          .toolbar(List.of(new Button("Save", "save")))
          .content(List.of(grid))
          .build();
    }

    @io.mateu.uidl.annotations.Action
    public Message save(HttpRequest httpRequest) {
      return new Message(
          "Saved allotment: "
              + edits(MatrixEdits.from(httpRequest, "stock", "allotment"))
              + "; rate: "
              + edits(MatrixEdits.from(httpRequest, "stock", "rate")));
    }

    @io.mateu.uidl.annotations.Action
    public Message moveWindow(HttpRequest httpRequest) {
      return new Message(
          "Window " + MatrixWindow.step(httpRequest) + " from " + MatrixWindow.start(httpRequest));
    }

    private static String edits(List<MatrixEdits.Edit> edits) {
      return edits.stream()
          .map(e -> e.rowId() + "@" + e.columnId() + "=" + e.value())
          .collect(Collectors.joining(", "));
    }
  }
}
