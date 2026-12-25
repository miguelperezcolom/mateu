// Wave 2 (date matrices) corpus fixtures — matrix-selection (a month × day strip), matrix-editor
// (sub-rows, editors, tone rules, batch edits) and matrix-spreadsheet (row filter, attribute
// columns, add column). Same screens as the Java MatrixConformanceFixtures. Dates are fixed.
import {
  action,
  Button,
  Form,
  MatrixCell,
  MatrixEditor,
  MatrixEdits,
  MatrixGrid,
  MatrixLegendItem,
  MatrixSelection,
  MatrixWindow,
  Message,
  title,
  ui,
  type ActionRequest,
  type ComponentTreeSupplier,
  type MatrixEdit,
  type MatrixRow,
} from "../../src/index.js";

/** A cell of the strip: past before 4 May, closed 10–14 May, on request 20 May, an event 1 June. */
export function stripCell(day: string): MatrixCell {
  // the strip declares no layers: these values must not travel
  const cell: MatrixCell = { value: "", values: { cost: "LEAK" } };
  if (day < "2026-05-04") return { ...cell, past: true };
  const weekday = new Date(day + "T00:00:00Z").getUTCDay();
  const weekend = weekday === 0 || weekday === 6;
  if (day >= "2026-05-10" && day <= "2026-05-14") {
    cell.tone = "danger";
    cell.tooltip = "Closed";
  } else if (weekend) cell.tone = "neutral";
  if (day === "2026-05-20") {
    cell.mark = "warning";
    cell.tooltip = "On request";
  }
  if (day === "2026-06-01") {
    cell.icon = "star";
    cell.tooltip = "Trade fair";
  }
  return cell;
}

@ui("/conformance/matrix-selection")
@title("Inventory")
class InventoryStripPage implements ComponentTreeSupplier {
  style(): null {
    return null;
  }

  component() {
    const strip = new MatrixGrid({
      ...MatrixGrid.monthDayStrip("inventory", "2026-05", "2026-06", stripCell),
      rowHeaderLabel: "Month",
      legend: [MatrixLegendItem.fill("Closed", "danger"), MatrixLegendItem.fill("Weekend", "neutral"), MatrixLegendItem.mark("On request", "warning")],
      selectionActions: [
        {
          actionId: "stopSell",
          label: "Stop sell",
          icon: "lock",
          confirmation: { message: "Close sales on {count} days?", confirmationText: "Stop sell" },
        },
        { actionId: "openSell", label: "Open sell" },
        { actionId: "moveToSeason", label: "High season", parameters: { season: "high" }, group: "Season" },
        { actionId: "moveToSeason", label: "Low season", parameters: { season: "low" }, group: "Season" },
      ],
    });
    return new Form({ title: "Inventory", content: [strip] });
  }

  @action()
  stopSell(rq: ActionRequest): Message {
    const days = MatrixSelection.dates(rq, "inventory");
    if (days.length === 0) return new Message("Nothing selected");
    return new Message(`Stop sell: ${days.length} days, ${days[0]} to ${days[days.length - 1]}`);
  }

  @action()
  openSell(rq: ActionRequest): Message {
    return new Message(`Open sell: ${MatrixSelection.from(rq, "inventory").length}`);
  }

  @action()
  moveToSeason(rq: ActionRequest): Message {
    return new Message(`Season ${MatrixSelection.parameter(rq, "season")}: ${MatrixSelection.dates(rq, "inventory").length} days`);
  }
}

function subRow(id: string, label: string, editable: boolean, editor: MatrixEditor | undefined, cells: MatrixCell[]): MatrixRow {
  return { id, label, editable, editor, cells };
}

@ui("/conformance/matrix-editor")
@title("Allotment")
class AllotmentPage implements ComponentTreeSupplier {
  style(): null {
    return null;
  }

  component() {
    const of = MatrixCell.of;
    const grid = new MatrixGrid({
      id: "allotment",
      rowHeaderLabel: "Room type",
      editMode: "batch",
      selection: "range",
      selectionActions: [{ actionId: "closeSales", label: "Close sales" }],
      toneRules: [
        { when: "value < 0", tone: "danger" },
        { when: "value === 0", tone: "warning" },
      ],
      legend: [MatrixLegendItem.fill("Overbooked", "danger"), MatrixLegendItem.mark("Changed by the hotel", "info")],
      columns: [
        { id: "2026-05-11", label: "Mon 11", group: "May 2026", past: true },
        { id: "2026-05-12", label: "Tue 12", group: "May 2026" },
        { id: "2026-05-13", label: "Wed 13", group: "May 2026" },
        { id: "2026-05-14", label: "Thu 14", group: "May 2026" },
      ],
      sections: [
        {
          id: "rooms",
          title: "Rooms",
          header: "Contract 2026 · net rates",
          rows: [
            {
              id: "dbl",
              label: "Double room",
              emphasis: true,
              cells: [of(10), of(10), of(8), of(8)],
              children: [
                subRow("dbl-allot", "Allotment", true, MatrixEditor.integer(0, null), [of(10), of(10), { value: "8", mark: "info", tooltip: "Changed by the hotel on 2 May" }, of(8)]),
                subRow("dbl-release", "Release (days)", true, MatrixEditor.integer(0, 30), [of(7), of(7), of(7), of(3)]),
                subRow("dbl-free", "Free", false, undefined, [of(2), of(0), { value: "-1", tone: "danger", tooltip: "One room overbooked" }, of(3)]),
              ],
            },
          ],
        },
      ],
    });
    return new Form({ title: "Allotment", toolbar: [new Button({ label: "Save", actionId: "save" })], content: [grid] });
  }

  @action()
  save(rq: ActionRequest): Message {
    const edits = MatrixEdits.from(rq, "allotment");
    return new Message(`Saved ${edits.length}: ${edits.map((e) => `${e.rowId}@${e.columnId}=${e.value}`).join(", ")}`);
  }

  @action()
  closeSales(rq: ActionRequest): Message {
    return new Message(`Closed ${MatrixSelection.from(rq, "allotment").length}`);
  }
}

function rateRow(id: string, label: string, code: string, board: string, bar: string): MatrixRow {
  return { id, label, editable: true, attributes: { code, board }, cells: [MatrixCell.of(bar), MatrixCell.of("")] };
}

@ui("/conformance/matrix-spreadsheet")
@title("Rates")
class RatesSheetPage implements ComponentTreeSupplier {
  style(): null {
    return null;
  }

  component() {
    const grid = new MatrixGrid({
      id: "rates",
      rowHeaderLabel: "Room",
      editMode: "batch",
      selection: "range",
      rowFilter: true,
      addColumnActionId: "addRatePlan",
      addColumnLabel: "Add rate plan",
      attributeColumns: [
        { id: "code", label: "Code" },
        { id: "board", label: "Board" },
      ],
      columns: [
        { id: "bar", label: "BAR", editor: { type: "number", min: 0, step: 0.5 } },
        { id: "note", label: "Note", editor: MatrixEditor.text() },
      ],
      sections: [
        {
          rows: [rateRow("dbl-bb", "Double", "DBL", "BB", "120.00"), rateRow("dbl-hb", "Double", "DBL", "HB", "150.00"), rateRow("sgl-bb", "Single", "SGL", "BB", "90.00")],
        },
      ],
    });
    return new Form({ title: "Rates", toolbar: [new Button({ label: "Save", actionId: "save" })], content: [grid] });
  }

  @action()
  save(rq: ActionRequest): Message {
    return new Message(`Saved ${MatrixEdits.from(rq, "rates").length}`);
  }

  @action()
  addRatePlan(): Message {
    return new Message("Add rate plan");
  }
}

function stockCell(allotment: number, sold: number, rate: string): MatrixCell {
  return MatrixCell.ofLayers({ allotment, sold, available: allotment - sold, rate, cost: "LEAK" }); // no layer declares cost: it must not travel
}

/**
 * Layers and window paging (3.4): every cell holds four values; the user picks the layers shown.
 * Allotment and Rate are editable, Available and Rate start hidden; « / » page the date window.
 */
@ui("/conformance/matrix-layers")
@title("Stock")
class StockLayersPage implements ComponentTreeSupplier {
  style(): null {
    return null;
  }

  component() {
    const grid = new MatrixGrid({
      id: "stock",
      rowHeaderLabel: "Room type",
      editMode: "batch",
      layers: [
        { id: "allotment", label: "Allotment", editable: true, editor: MatrixEditor.integer(0, null) },
        { id: "sold", label: "Sold" },
        { id: "available", label: "Available", hidden: true },
        { id: "rate", label: "Rate", editable: true, hidden: true, editor: { type: "number", min: 0 } },
      ],
      windowActionId: "moveWindow",
      windowStart: "2026-05-11",
      windowLabel: "11–13 May 2026",
      columns: [
        { id: "2026-05-11", label: "Mon 11", group: "May 2026" },
        { id: "2026-05-12", label: "Tue 12", group: "May 2026" },
        { id: "2026-05-13", label: "Wed 13", group: "May 2026" },
      ],
      sections: [
        {
          rows: [
            { id: "dbl", label: "Double room", editable: true, cells: [stockCell(10, 6, "120.00"), stockCell(10, 8, "120.00"), stockCell(8, 8, "135.00")] },
            {
              id: "sgl",
              label: "Single room",
              editable: true,
              cells: [
                // the plain value is the first layer's (allotment)
                { value: "4", values: { sold: "2", available: "2", rate: "80.00" } },
                stockCell(4, 1, "80.00"),
                stockCell(4, 0, "80.00"),
              ],
            },
          ],
        },
      ],
    });
    return new Form({ title: "Stock", toolbar: [new Button({ label: "Save", actionId: "save" })], content: [grid] });
  }

  @action()
  save(rq: ActionRequest): Message {
    const edits = (list: MatrixEdit[]) => list.map((e) => `${e.rowId}@${e.columnId}=${e.value}`).join(", ");
    return new Message(`Saved allotment: ${edits(MatrixEdits.from(rq, "stock", "allotment"))}; rate: ${edits(MatrixEdits.from(rq, "stock", "rate"))}`);
  }

  @action()
  moveWindow(rq: ActionRequest): Message {
    return new Message(`Window ${MatrixWindow.step(rq)} from ${MatrixWindow.start(rq) ?? "null"}`);
  }
}

export const matrixCases: Record<string, Function> = {
  "matrix-selection": InventoryStripPage,
  "matrix-selection-action": InventoryStripPage,
  "matrix-selection-action-parameters": InventoryStripPage,
  "matrix-editor": AllotmentPage,
  "matrix-editor-save": AllotmentPage,
  "matrix-spreadsheet": RatesSheetPage,
  "matrix-layers": StockLayersPage,
  "matrix-layers-save": StockLayersPage,
  "matrix-layers-window": StockLayersPage,
};
