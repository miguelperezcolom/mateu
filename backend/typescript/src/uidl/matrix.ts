// The MatrixGrid (rows × columns of cells) and its wave 2 helpers: the month × day strip builder,
// the selection a selection action receives and the batch edits a host's Save carries. Same wire
// names and rules as the Java reference (io.mateu.uidl.data.Matrix*); every wave 2 member is
// experimental.
import { fluent, type ComponentProps } from "./components.js";

/** One cell of a matrix. `value` travels as text; absent members are the defaults. */
export interface MatrixCell {
  value?: string | number | boolean | null;
  /** The cell's FILL. */
  tone?: string;
  link?: boolean;
  /** A second, independent state drawn as a ring in this tone. */
  mark?: string;
  icon?: string;
  tooltip?: string;
  /** The cell does not exist (31 Feb): blank, never selected, never edited. */
  disabled?: boolean;
  /** Greyed (a day already gone): shown, never edited. */
  past?: boolean;
}
export const MatrixCell = {
  of(value: unknown): MatrixCell {
    return { value: value === null || value === undefined ? "" : String(value) };
  },
  /** A cell that does not exist in the grid's shape (a day a month does not have). */
  none(): MatrixCell {
    return { value: "", disabled: true };
  },
};

/** How a cell is edited: `integer`, `number` or `text` (the default). */
export interface MatrixEditor {
  type?: "integer" | "number" | "text" | string;
  min?: number;
  max?: number;
  step?: number;
}
export const MatrixEditor = {
  /** An integer editor; with bounds (either may be null) it also steps by 1. */
  integer(min?: number | null, max?: number | null): MatrixEditor {
    if (min === undefined && max === undefined) return { type: "integer" };
    return { type: "integer", min: min ?? undefined, max: max ?? undefined, step: 1 };
  },
  number(): MatrixEditor {
    return { type: "number" };
  },
  text(): MatrixEditor {
    return { type: "text" };
  },
};

export interface MatrixColumn {
  id?: string;
  label?: string;
  /** Consecutive columns of the same group share a spanning header. */
  group?: string;
  tone?: string;
  past?: boolean;
  editor?: MatrixEditor;
}

export interface MatrixRow {
  id?: string;
  label?: string;
  cells?: MatrixCell[];
  editable?: boolean;
  emphasis?: boolean;
  /** Nested sub-rows, drawn indented and shaded, folded by a toggle on this row. */
  children?: MatrixRow[];
  /** Starts folded. */
  collapsed?: boolean;
  editor?: MatrixEditor;
  /** Values shown in the grid's `attributeColumns`, matched by the row filter. */
  attributes?: Record<string, string | null | undefined>;
}

export interface MatrixSection {
  id?: string;
  title?: string;
  collapsed?: boolean;
  rows?: MatrixRow[];
  /** Free text on the section's header line, after its title. */
  header?: string;
}

export type MatrixSelectionMode = "none" | "cell" | "range" | "rowRange";
export type MatrixEditMode = "immediate" | "batch";
export type MatrixLegendKind = "fill" | "mark";

/** A bulk action over the selected cells (runs with `parameters._selection`). */
/** The texts of a confirmation question; what is left out takes the client's default. */
export interface ConfirmationTexts {
  title?: string;
  message?: string;
  confirmationText?: string;
  denialText?: string;
}

/**
 * A bulk action over the selected cells. `parameters` travel with `_selection` (read them with
 * {@link MatrixSelection.parameter}), so one method serves several entries; actions with the same
 * `group` are one menu named by it; a `confirmation` asks first (`{count}` in its message is the
 * number of cells selected).
 */
export interface MatrixSelectionAction {
  actionId: string;
  label?: string;
  icon?: string;
  parameters?: Record<string, unknown>;
  group?: string;
  confirmation?: ConfirmationTexts;
}

/** Client-evaluated per cell (`value`, `row`, `column`); the first match wins over the cell's tone. */
export interface MatrixToneRule {
  when: string;
  tone: string;
}

export interface MatrixLegendItem {
  label?: string;
  tone?: string;
  kind?: MatrixLegendKind;
}
export const MatrixLegendItem = {
  fill(label: string, tone: string): MatrixLegendItem {
    return { label, tone, kind: "fill" };
  },
  mark(label: string, tone: string): MatrixLegendItem {
    return { label, tone, kind: "mark" };
  },
};

export interface MatrixGridProps extends ComponentProps {
  rowHeaderLabel?: string;
  columns?: MatrixColumn[];
  sections?: MatrixSection[];
  cellActionId?: string;
  editActionId?: string;
  selection?: MatrixSelectionMode;
  selectionActions?: MatrixSelectionAction[];
  selectionActionId?: string;
  editMode?: MatrixEditMode;
  toneRules?: MatrixToneRule[];
  legend?: MatrixLegendItem[];
  rowFilter?: boolean;
  attributeColumns?: MatrixColumn[];
  addColumnActionId?: string;
  addColumnLabel?: string;
}

/** A "yyyy-MM" month. */
export type YearMonth = string;
/** A "yyyy-MM-dd" day. */
export type IsoDate = string;

function parseYearMonth(value: YearMonth): { year: number; month: number } {
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) throw new Error(`Not a yyyy-MM month: ${value}`);
  const month = Number(m[2]);
  if (month < 1 || month > 12) throw new Error(`Not a yyyy-MM month: ${value}`);
  return { year: Number(m[1]), month };
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

const MatrixGridBase = fluent<MatrixGridProps>("MatrixGrid");

/** Rows × columns of cells: availability, allotments, rate sheets… */
export class MatrixGrid extends MatrixGridBase {
  declare readonly wireType: string;

  /** The column id of a day of the month in a {@link MatrixGrid.monthDayStrip}: `d1`…`d31`. */
  static dayColumnId(dayOfMonth: number): string {
    return "d" + dayOfMonth;
  }

  /** The row id of a month in a {@link MatrixGrid.monthDayStrip}: `yyyy-MM`. */
  static monthRowId(year: number, month: number): YearMonth {
    return `${pad(year, 4)}-${pad(month)}`;
  }

  /**
   * A month × day STRIP: one row per month from `from` to `to` (`yyyy-MM`, labelled "May 2026"),
   * 31 day columns `d1`…`d31`, the days a month does not have as disabled cells, and `rowRange`
   * selection (a date range across months). `cellOf` builds the cell of each real day
   * (`yyyy-MM-dd`).
   */
  static monthDayStrip(id: string, from: YearMonth, to: YearMonth, cellOf: (day: IsoDate) => MatrixCell | null | undefined, locale = "en"): MatrixGrid {
    const columns: MatrixColumn[] = [];
    for (let d = 1; d <= 31; d++) columns.push({ id: MatrixGrid.dayColumnId(d), label: String(d) });
    const rows: MatrixRow[] = [];
    let { year, month } = parseYearMonth(from);
    const end = parseYearMonth(to);
    const monthName = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
    while (year < end.year || (year === end.year && month <= end.month)) {
      const length = daysIn(year, month);
      const cells: MatrixCell[] = [];
      for (let d = 1; d <= 31; d++) {
        if (d > length) cells.push(MatrixCell.none());
        else cells.push(cellOf(`${pad(year, 4)}-${pad(month)}-${pad(d)}`) ?? MatrixCell.of(""));
      }
      const name = monthName.format(new Date(Date.UTC(year, month - 1, 1)));
      const label = name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) + " " + year;
      rows.push({ id: MatrixGrid.monthRowId(year, month), label, cells, editable: false, emphasis: false });
      month++;
      if (month > 12) {
        month = 1;
        year++;
      }
    }
    return new MatrixGrid({ id, columns, sections: [{ id: "months", collapsed: false, rows }], selection: "rowRange" });
  }
}

/** What the helpers read a request from: an action's request, or the wire request itself. */
export interface MatrixRequest {
  parameters?: Record<string, unknown> | null;
  componentState?: Record<string, unknown> | null;
}

function initiatorState(rq: MatrixRequest): Record<string, unknown> | undefined {
  const initiator = rq.parameters?.["initiatorState"];
  return initiator && typeof initiator === "object" && !Array.isArray(initiator) ? (initiator as Record<string, unknown>) : undefined;
}

/** One selected cell. */
export interface MatrixSelectedCell {
  rowId: string;
  columnId: string;
}

/**
 * The cells selected in a {@link MatrixGrid}, as the request carries them: the `_selection`
 * parameter of a selection action, else the page's `<gridId>_selection` state. Rows in display
 * order, columns in column order.
 */
export const MatrixSelection = {
  /** The state key the selection of grid `gridId` travels under. */
  stateKey(gridId: string): string {
    return gridId + "_selection";
  },

  from(request: MatrixRequest | null | undefined, gridId: string): MatrixSelectedCell[] {
    if (!request) return [];
    const key = MatrixSelection.stateKey(gridId);
    let raw: unknown = request.parameters?.["_selection"];
    if (raw === undefined || raw === null) raw = initiatorState(request)?.[key];
    if (raw === undefined || raw === null) raw = request.componentState?.[key];
    return MatrixSelection.cellsOf(raw);
  },

  /** A parameter the selection action declared ({@link MatrixSelectionAction.parameters}), as text. */
  parameter(request: MatrixRequest | null | undefined, name: string): string | undefined {
    const value = request?.parameters?.[name];
    return value === undefined || value === null ? undefined : String(value);
  },

  /** Reads a selection value (`[{rowId, columnIds: [...]}]`) into cells. */
  cellsOf(raw: unknown): MatrixSelectedCell[] {
    const out: MatrixSelectedCell[] = [];
    if (!Array.isArray(raw)) return out;
    for (const entry of raw) {
      if (!entry || typeof entry !== "object") continue;
      const { rowId, columnIds } = entry as Record<string, unknown>;
      if (rowId === undefined || rowId === null || !Array.isArray(columnIds)) continue;
      for (const column of columnIds) if (column !== undefined && column !== null) out.push({ rowId: String(rowId), columnId: String(column) });
    }
    return out;
  },

  /**
   * The selected days of a {@link MatrixGrid.monthDayStrip} (`yyyy-MM-dd`): rows `yyyy-MM` by
   * columns `dN`. Cells that are not a day of a month are left out.
   */
  dates(request: MatrixRequest | null | undefined, gridId: string): IsoDate[] {
    const out: IsoDate[] = [];
    for (const cell of MatrixSelection.from(request, gridId)) {
      let ym: { year: number; month: number };
      try {
        ym = parseYearMonth(cell.rowId);
      } catch {
        continue;
      }
      const m = /^d(\d+)$/.exec(cell.columnId);
      if (!m) continue;
      const day = Number(m[1]);
      if (day >= 1 && day <= daysIn(ym.year, ym.month)) out.push(`${pad(ym.year, 4)}-${pad(ym.month)}-${pad(day)}`);
    }
    return out;
  },
};

/** One edited cell, the value as typed. */
export interface MatrixEdit {
  rowId: string;
  columnId: string;
  value: string;
}

/**
 * The batch edits of a {@link MatrixGrid} (`editMode: "batch"`), as the page's Save carries them in
 * `<gridId>_edits` (`rowId → columnId → value`). The server checks them again before writing — the
 * browser is not trusted.
 */
export const MatrixEdits = {
  /** The state key the edits of grid `gridId` travel under. */
  stateKey(gridId: string): string {
    return gridId + "_edits";
  },

  from(request: MatrixRequest | null | undefined, gridId: string): MatrixEdit[] {
    if (!request) return [];
    const key = MatrixEdits.stateKey(gridId);
    let raw: unknown = request.componentState?.[key];
    if (raw === undefined || raw === null) raw = initiatorState(request)?.[key];
    return MatrixEdits.editsOf(raw);
  },

  /** Reads an edits value (`{rowId: {columnId: value}}`) into edits, in the order it holds them. */
  editsOf(raw: unknown): MatrixEdit[] {
    const out: MatrixEdit[] = [];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const [rowId, columns] of Object.entries(raw as Record<string, unknown>)) {
      if (!columns || typeof columns !== "object" || Array.isArray(columns)) continue;
      for (const [columnId, value] of Object.entries(columns as Record<string, unknown>)) {
        out.push({ rowId, columnId, value: value === null || value === undefined ? "" : String(value) });
      }
    }
    return out;
  },
};
