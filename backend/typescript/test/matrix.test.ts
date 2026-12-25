import { describe, expect, test } from "vitest";
import { MatrixCell, MatrixEditor, MatrixEdits, MatrixGrid, MatrixLegendItem, MatrixSelection, MatrixWindow, type MatrixRow } from "../src/index.js";
import { Mapper } from "../src/core/mapper/mapper.js";

describe("MatrixGrid.monthDayStrip", () => {
  const strip = MatrixGrid.monthDayStrip("inv", "2026-01", "2026-03", (day) => MatrixCell.of(day.slice(8)));
  const rows = strip.sections![0]!.rows!;

  test("one row per month, 31 day columns, rowRange selection", () => {
    expect(strip.wireType).toBe("MatrixGrid");
    expect(strip.id).toBe("inv");
    expect(strip.selection).toBe("rowRange");
    expect(strip.columns!.map((c) => c.id)).toEqual(Array.from({ length: 31 }, (_, i) => `d${i + 1}`));
    expect(strip.columns!.map((c) => c.label)).toEqual(Array.from({ length: 31 }, (_, i) => String(i + 1)));
    expect(rows.map((r) => [r.id, r.label])).toEqual([
      ["2026-01", "January 2026"],
      ["2026-02", "February 2026"],
      ["2026-03", "March 2026"],
    ]);
  });

  test("the days a month does not have are disabled cells", () => {
    const feb = rows[1]!.cells!;
    expect(feb).toHaveLength(31);
    expect(feb[27]).toEqual({ value: "28" });
    expect(feb.slice(28)).toEqual([MatrixCell.none(), MatrixCell.none(), MatrixCell.none()]);
    expect(rows[0]!.cells![30]).toEqual({ value: "31" });
  });

  test("crosses the year and labels in the given locale", () => {
    const es = MatrixGrid.monthDayStrip("x", "2026-12", "2027-01", () => null, "es");
    expect(es.sections![0]!.rows!.map((r) => [r.id, r.label])).toEqual([
      ["2026-12", "Diciembre 2026"],
      ["2027-01", "Enero 2027"],
    ]);
    expect(es.sections![0]!.rows![0]!.cells![0]).toEqual({ value: "" });
  });
});

describe("MatrixSelection", () => {
  const selection = [
    { rowId: "2026-02", columnIds: ["d27", "d28", "d29", "d30"] },
    { rowId: "2026-03", columnIds: ["d1"] },
  ];

  test("reads the _selection parameter first, then the initiator state, then the component state", () => {
    expect(MatrixSelection.from({ parameters: { _selection: selection }, componentState: { inv_selection: [] } }, "inv")).toHaveLength(5);
    expect(MatrixSelection.from({ parameters: { initiatorState: { inv_selection: selection } } }, "inv")).toHaveLength(5);
    expect(MatrixSelection.from({ componentState: { inv_selection: [{ rowId: "r", columnIds: ["a", "b"] }] } }, "inv")).toEqual([
      { rowId: "r", columnId: "a" },
      { rowId: "r", columnId: "b" },
    ]);
    expect(MatrixSelection.from(null, "inv")).toEqual([]);
    expect(MatrixSelection.stateKey("inv")).toBe("inv_selection");
  });

  test("ignores malformed entries", () => {
    expect(MatrixSelection.cellsOf([{ rowId: "r" }, { columnIds: ["a"] }, "x", { rowId: "r", columnIds: [null, "b"] }])).toEqual([{ rowId: "r", columnId: "b" }]);
    expect(MatrixSelection.cellsOf({})).toEqual([]);
  });

  test("dates leaves out what is not a day of a strip month", () => {
    expect(MatrixSelection.dates({ parameters: { _selection: [...selection, { rowId: "nope", columnIds: ["d1"] }, { rowId: "2026-03", columnIds: ["x2"] }] } }, "inv")).toEqual([
      "2026-02-27",
      "2026-02-28",
      "2026-03-01",
    ]);
  });
});

describe("MatrixEdits", () => {
  test("reads <id>_edits from the state (else the initiator state), in the order it holds them", () => {
    const edits = { a: { c1: "5", c2: 6 }, b: { c3: null } };
    expect(MatrixEdits.from({ componentState: { g_edits: edits } }, "g")).toEqual([
      { rowId: "a", columnId: "c1", value: "5" },
      { rowId: "a", columnId: "c2", value: "6" },
      { rowId: "b", columnId: "c3", value: "" },
    ]);
    expect(MatrixEdits.from({ parameters: { initiatorState: { g_edits: { a: { c: "1" } } } } }, "g")).toEqual([{ rowId: "a", columnId: "c", value: "1" }]);
    expect(MatrixEdits.from({}, "g")).toEqual([]);
    expect(MatrixEdits.editsOf([1])).toEqual([]);
    expect(MatrixEdits.stateKey("g")).toBe("g_edits");
  });
});

describe("the MatrixGrid wire", () => {
  test("defaults travel as absent, rows are padded to the columns, editors default to text", () => {
    const mapper = new Mapper();
    const child: MatrixRow = { id: "c", cells: [MatrixCell.of(1), MatrixCell.of(2), MatrixCell.of(3)], editor: {} };
    const dto = mapper.mapComponent(
      new MatrixGrid({
        id: "g",
        selection: "none",
        editMode: "immediate",
        columns: [{ id: "a" }, { id: "b", editor: MatrixEditor.integer(0, 9) }],
        toneRules: [{ when: " ", tone: "danger" }, { when: "value < 0", tone: "danger" }],
        legend: [MatrixLegendItem.mark("M", "info"), { label: "F", tone: "neutral" }],
        selectionActionId: "",
        sections: [{ rows: [{ id: "r", cells: [MatrixCell.of(1)], attributes: { k: "v", n: null }, children: [child] }] }],
      }),
    );
    const md = dto.metadata as Record<string, unknown>;
    expect(md["selection"]).toBeUndefined();
    expect(md["editMode"]).toBeUndefined();
    expect(md["selectionActionId"]).toBeUndefined();
    expect(md["toneRules"]).toEqual([{ when: "value < 0", tone: "danger" }]);
    expect(md["legend"]).toEqual([
      { label: "M", tone: "info", kind: "mark" },
      { label: "F", tone: "neutral", kind: "fill" },
    ]);
    expect((md["columns"] as Record<string, unknown>[])[1]!["editor"]).toEqual({ type: "integer", min: 0, max: 9, step: 1 });
    const section = (md["sections"] as Record<string, unknown>[])[0]!;
    expect(section["id"]).toBe("section0");
    const row = (section["rows"] as Record<string, unknown>[])[0]!;
    expect((row["cells"] as unknown[]).length).toBe(2);
    expect((row["cells"] as unknown[])[1]).toEqual({ value: "", link: false });
    expect(row["attributes"]).toEqual({ k: "v" });
    const nested = (row["children"] as Record<string, unknown>[])[0]!;
    expect((nested["cells"] as unknown[]).length).toBe(2);
    expect(nested["editor"]).toEqual({ type: "text" });
  });
});

describe("MatrixGrid layers and window paging (3.4)", () => {
  test("the wire carries the layers and the cells' values", () => {
    const dto = new Mapper().mapComponent(
      new MatrixGrid({
        id: "stock",
        columns: [{ id: "c1" }],
        layers: [
          { id: "allotment", label: "Allotment", editable: true, editor: MatrixEditor.integer(0, null) },
          { id: "sold" },
          { id: "allotment", label: "Again" },
          { id: " ", label: "No id" },
        ],
        windowActionId: "move",
        windowStart: " ",
        sections: [{ rows: [{ id: "r", cells: [MatrixCell.ofLayers({ allotment: 10, sold: null })] }] }],
      }),
    );
    const md = dto.metadata as Record<string, unknown>;
    const layers = md["layers"] as Record<string, unknown>[];
    expect(layers.map((l) => l["id"])).toEqual(["allotment", "sold"]);
    expect(layers[1]!["label"]).toBe("sold");
    expect(layers[0]!["editor"]).toEqual({ type: "integer", min: 0, max: undefined, step: 1 });
    expect(md["windowActionId"]).toBe("move");
    expect(md["windowStart"]).toBeUndefined();
    const cell = ((md["sections"] as Record<string, unknown>[])[0]!["rows"] as Record<string, unknown>[])[0]!["cells"] as Record<string, unknown>[];
    expect(cell[0]!["values"]).toEqual({ allotment: "10" });
    // a blank plain value travels as the first layer's, for clients that know no layers
    expect(cell[0]!["value"]).toBe("10");
  });

  test("a grid without layers sends neither layers nor values", () => {
    const md = new Mapper().mapComponent(new MatrixGrid({ id: "g", columns: [{ id: "a" }], sections: [{ rows: [{ id: "r", cells: [MatrixCell.of(3)] }] }] }))
      .metadata as Record<string, unknown>;
    expect(md["layers"]).toBeUndefined();
    const row = ((md["sections"] as Record<string, unknown>[])[0]!["rows"] as Record<string, unknown>[])[0]!;
    expect((row["cells"] as Record<string, unknown>[])[0]!["values"]).toBeUndefined();
  });

  test("each layer is read from its own state key", () => {
    const rq = { componentState: { stock_edits_rate: { dbl: { c1: "99.5" } }, stock_edits: { dbl: { c1: "1" } } } };
    expect(MatrixEdits.from(rq, "stock", "rate")).toEqual([{ rowId: "dbl", columnId: "c1", value: "99.5" }]);
    expect(MatrixEdits.from(rq, "stock")).toEqual([{ rowId: "dbl", columnId: "c1", value: "1" }]);
    expect(MatrixEdits.stateKey("stock", "sold")).toBe("stock_edits_sold");
    expect(MatrixEdits.stateKey("stock", "")).toBe("stock_edits");
  });

  test("the window action reads its direction and start", () => {
    const rq = { parameters: { _direction: "previous", _windowStart: "2026-05-11" } };
    expect(MatrixWindow.step(rq)).toBe(-1);
    expect(MatrixWindow.start(rq)).toBe("2026-05-11");
    expect(MatrixWindow.step({ parameters: { _direction: "next" } })).toBe(1);
    expect(MatrixWindow.step(null)).toBe(0);
    expect(MatrixWindow.start(undefined)).toBeUndefined();
  });
});
