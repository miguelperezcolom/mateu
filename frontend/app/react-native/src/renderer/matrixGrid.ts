/**
 * Matrix grids (wire type `MatrixGrid`): rows (metrics, room types…) × columns (dates…), the shape
 * of an availability or forecast grid. Same contract as the web renderers:
 *
 *  - consecutive columns sharing a `group` get ONE spanning header above theirs;
 *  - a section with a non-blank title is a header row that toggles its rows (client-side, initial
 *    state = `collapsed`); a blank title puts its rows at the top level, with no header;
 *  - a cell tone wins over its column tone (info, success, warning, danger, neutral);
 *  - a `link` cell dispatches `cellActionId`, an edited cell of an `editable` row dispatches
 *    `editActionId` — both with `{ _rowId, _columnId, _value }`; an unchanged value dispatches nothing.
 *
 * Wave 2 (§6/§7/§9 of design/backoffice-components.md, "Drawing contract"): cell mark/icon/tooltip/
 * disabled/past, sub-rows (`children`, indented and shaded, folded by a toggle on the parent), section
 * header text, cell selection (`<gridId>_selection`), editors and batch edits (`<gridId>_edits`), live
 * tone rules, legend, row filter, attribute columns, add column. The selection/editing rules
 * themselves live in `matrixModel.ts` (held to the client corpora).
 *
 * Pure logic (no react-native import) so it runs under `node --test` — the React web renderers
 * (Primer, UI5, SLDS) import it too (`@rn/renderer/matrixGrid`).
 */

import {
  cellKey, editsFrom, normalisedMode, rowsMatchingFilter, toneByRules,
  type EditableColumn, type EditableRow, type MatrixEdits, type MatrixEditor, type SelectionShape,
} from './matrixModel.ts';
import { LAYER_SEP } from './matrixLayers.ts';

export type Tone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface MatrixColumnMeta {
  id?: string | null; label?: string | null; group?: string | null; tone?: string | null;
  past?: boolean; editor?: MatrixEditor | null;
}
export interface MatrixCellMeta {
  value?: string | null; tone?: string | null; link?: boolean;
  mark?: string | null; icon?: string | null; tooltip?: string | null; disabled?: boolean; past?: boolean;
  /** The value in each of the grid's layers, by layer id (3.4); `value` is the first layer's when absent. */
  values?: Record<string, string | null | undefined> | null;
}
export interface MatrixRowMeta {
  id?: string | null; label?: string | null; cells?: MatrixCellMeta[] | null; editable?: boolean; emphasis?: boolean;
  children?: MatrixRowMeta[] | null; collapsed?: boolean; editor?: MatrixEditor | null;
  attributes?: Record<string, string | null | undefined> | null;
  /** Client-only, on a row drawn for a layer (`matrixLayers.layeredGrid`): the layer it shows. */
  layerId?: string;
  /** Client-only, on a sub-row of an expanded row: the layer's label, the row's own label, whether it is the first. */
  layerLabel?: string;
  rowLabel?: string;
  layerFirst?: boolean;
}
/** A layer of the grid (3.4): one of the values each cell holds; the user picks the layers shown. */
export interface MatrixLayerMeta { id: string; label?: string | null; editable?: boolean; hidden?: boolean; editor?: MatrixEditor | null }
export interface MatrixSectionMeta {
  id?: string | null; title?: string | null; collapsed?: boolean; rows?: MatrixRowMeta[] | null; header?: string | null;
}
export interface MatrixSelectionActionMeta {
  actionId?: string | null;
  label?: string | null;
  icon?: string | null;
  /** fixed parameters sent with `_selection` */
  parameters?: Record<string, unknown> | null;
  /** the menu it is an item of; absent for a button of its own */
  group?: string | null;
  /** the question asked before it runs; `{count}` in its message is the number of cells selected */
  confirmation?: { title?: string | null; message?: string | null; confirmationText?: string | null; denialText?: string | null } | null;
}

/** What the selection bar shows: an action of its own, or a menu of the actions sharing a group. */
export type SelectionBarItem =
  | { kind: 'action'; action: MatrixSelectionActionMeta }
  | { kind: 'group'; label: string; actions: MatrixSelectionActionMeta[] };

/** The bar's items in declaration order; a group stands where its first action was declared
 *  (libs/mateu matrixModel.selectionBarItems). Actions without an id are left out. */
export const selectionBarItems = (actions: (MatrixSelectionActionMeta | null | undefined)[] | null | undefined): SelectionBarItem[] => {
  const items: SelectionBarItem[] = [];
  const groups = new Map<string, MatrixSelectionActionMeta[]>();
  for (const action of actions ?? []) {
    if (!action || !(action.actionId ?? '').trim()) continue;
    const group = (action.group ?? '').trim();
    if (!group) { items.push({ kind: 'action', action }); continue; }
    const members = groups.get(group);
    if (members) { members.push(action); continue; }
    const created = [action];
    groups.set(group, created);
    items.push({ kind: 'group', label: group, actions: created });
  }
  return items;
};

/** What a selection action sends: its own parameters, and the selection (which always wins). */
export const selectionActionParameters = (action: MatrixSelectionActionMeta, entries: unknown): Record<string, unknown> =>
  ({ ...(action.parameters ?? {}), _selection: entries });

/** A selection action's question with `{count}` as the number of cells selected. */
export const selectionConfirmationMessage = (message: string | null | undefined, count: number): string | undefined =>
  message == null ? undefined : message.split('{count}').join(String(count));
export interface MatrixToneRuleMeta { when?: string | null; tone?: string | null }
export interface MatrixLegendItemMeta { label?: string | null; tone?: string | null; kind?: string | null }
export interface MatrixGridMeta {
  rowHeaderLabel?: string | null;
  columns?: MatrixColumnMeta[] | null;
  sections?: MatrixSectionMeta[] | null;
  cellActionId?: string | null;
  editActionId?: string | null;
  selection?: string | null;
  selectionActions?: MatrixSelectionActionMeta[] | null;
  selectionActionId?: string | null;
  editMode?: string | null;
  toneRules?: MatrixToneRuleMeta[] | null;
  legend?: MatrixLegendItemMeta[] | null;
  rowFilter?: boolean;
  attributeColumns?: MatrixColumnMeta[] | null;
  addColumnActionId?: string | null;
  addColumnLabel?: string | null;
  /** The layers a cell's values are in (3.4). */
  layers?: MatrixLayerMeta[] | null;
  /** The action « / » run with `_direction` and `_windowStart` (3.4). */
  windowActionId?: string | null;
  windowStart?: string | null;
  windowLabel?: string | null;
}

export interface GroupHeader {
  /** The group label; '' for a run of ungrouped columns (an empty spacer). */
  label: string;
  /** Index of the first column of the run. */
  start: number;
  span: number;
}

export type MatrixLine =
  | { kind: 'section'; key: string; sectionIndex: number; title: string; collapsed: boolean; header?: string }
  | {
    kind: 'row'; key: string; sectionIndex: number; row: MatrixRowMeta;
    /** 0 for a section's own rows, 1 for their children… */
    depth?: number;
    /** The toggle key (see {@link rowToggleKey}) when the row has children. */
    toggleKey?: string;
    /** Whether its children show (only meaningful with a toggleKey). */
    expanded?: boolean;
  };

const TONES: ReadonlySet<string> = new Set(['info', 'success', 'warning', 'danger', 'neutral']);

const normTone = (tone: string | null | undefined): Tone | undefined => {
  const t = (tone ?? '').trim().toLowerCase();
  return TONES.has(t) ? (t as Tone) : undefined;
};

/** The tone a cell paints with: its own when it has one, else its column's, else none. */
export const cellTone = (cell: MatrixCellMeta | undefined, column: MatrixColumnMeta | undefined): Tone | undefined =>
  normTone(cell?.tone) ?? normTone(column?.tone);

/**
 * The spanning headers above the column headers: one per run of consecutive columns sharing a
 * group. Empty when no column declares a group (no extra header row then).
 */
export const groupHeaders = (columns: MatrixColumnMeta[] | null | undefined): GroupHeader[] => {
  const cols = columns ?? [];
  if (!cols.some((c) => (c.group ?? '').trim())) return [];
  const out: GroupHeader[] = [];
  cols.forEach((c, i) => {
    const label = (c.group ?? '').trim();
    const last = out[out.length - 1];
    if (last && last.label === label) last.span++;
    else out.push({ label, start: i, span: 1 });
  });
  return out;
};

export const sectionKey = (section: MatrixSectionMeta, index: number): string =>
  (section.id ?? '').trim() || `#${index}`;

const hasTitle = (section: MatrixSectionMeta): boolean => !!(section.title ?? '').trim();

/** The collapse key of a parent row (one set holds sections and rows: a row key never looks like a section's). */
export const rowToggleKey = (row: MatrixRowMeta): string => `row:${(row.id ?? '').trim()}`;

const hasChildren = (row: MatrixRowMeta): boolean => (row.children ?? []).length > 0;

/**
 * The initial collapse state: the keys of the titled sections the wire marks `collapsed`, and of the
 * parent rows it marks `collapsed`.
 */
export const initialCollapsed = (meta: MatrixGridMeta): Set<string> => {
  const out = new Set<string>();
  const visit = (row: MatrixRowMeta) => {
    if (hasChildren(row)) {
      if (row.collapsed) out.add(rowToggleKey(row));
      (row.children ?? []).forEach(visit);
    }
  };
  (meta.sections ?? []).forEach((s, i) => {
    if (hasTitle(s) && s.collapsed) out.add(sectionKey(s, i));
    (s.rows ?? []).forEach(visit);
  });
  return out;
};

/** Returns a new set with `key` toggled. */
export const toggleSection = (collapsed: ReadonlySet<string>, key: string): Set<string> => {
  const next = new Set(collapsed);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
};

/**
 * The lines to paint, top to bottom: a header line per titled section, followed by its rows unless
 * collapsed; the rows of an untitled section at the top level. A row's children follow it, one
 * level deeper, unless the row is folded.
 *
 * With a filter text (the row filter), only the rows it keeps are drawn (`rowsMatchingFilter`: a match,
 * its ancestors and its descendants), everything kept is shown unfolded, and a section with nothing
 * kept is left out.
 */
export const matrixLines = (meta: MatrixGridMeta, collapsed: ReadonlySet<string>, filterText?: string | null): MatrixLine[] => {
  const out: MatrixLine[] = [];
  const filtering = !!(filterText ?? '').trim();
  (meta.sections ?? []).forEach((section, sectionIndex) => {
    const key = sectionKey(section, sectionIndex);
    const titled = hasTitle(section);
    const kept = filtering ? rowsMatchingFilter((section.rows ?? []) as never, filterText) : null;
    if (kept && kept.size === 0) return;
    const isCollapsed = titled && !filtering && collapsed.has(key);
    if (titled) {
      const header = (section.header ?? '').trim();
      out.push({ kind: 'section', key, sectionIndex, title: (section.title ?? '').trim(), collapsed: isCollapsed, ...(header ? { header } : {}) });
    }
    if (isCollapsed) return;
    const push = (row: MatrixRowMeta, rowIndex: number, depth: number, parentKey: string) => {
      if (kept && !kept.has(row.id ?? '')) return;
      const lineKey = `${parentKey}/${(row.id ?? '').trim() || rowIndex}`;
      if (!hasChildren(row)) {
        out.push({ kind: 'row', key: lineKey, sectionIndex, row, ...(depth ? { depth } : {}) });
        return;
      }
      const toggleKey = rowToggleKey(row);
      const expanded = filtering || !collapsed.has(toggleKey);
      out.push({ kind: 'row', key: lineKey, sectionIndex, row, ...(depth ? { depth } : {}), toggleKey, expanded });
      if (expanded) (row.children ?? []).forEach((child, i) => push(child, i, depth + 1, lineKey));
    };
    (section.rows ?? []).forEach((row, rowIndex) => push(row, rowIndex, 0, key));
  });
  return out;
};

type RowLine = Extract<MatrixLine, { kind: 'row' }>;

/** The row lines among the lines (the rows ON SCREEN, in order). */
export const rowLines = (lines: MatrixLine[]): RowLine[] => lines.filter((l): l is RowLine => l.kind === 'row');

export interface CellParameters { _rowId: string; _columnId: string; _value: string }

export const cellParameters = (
  row: MatrixRowMeta, column: MatrixColumnMeta, value: string | null | undefined,
): CellParameters => ({ _rowId: row.id ?? '', _columnId: column.id ?? '', _value: value ?? '' });

/** A link cell is tappable only when the grid declares a cellActionId. */
export const isActionableLink = (meta: MatrixGridMeta, cell: MatrixCellMeta | undefined): boolean =>
  !!cell?.link && !!(meta.cellActionId ?? '').trim();

/** Whether committing `next` over `previous` must dispatch: only when there is somewhere to send it and it changed. */
export const shouldCommit = (
  meta: MatrixGridMeta, previous: string | null | undefined, next: string | null | undefined,
): boolean => !!(meta.editActionId ?? '').trim() && (previous ?? '') !== (next ?? '');

/**
 * The screen-reader name of a cell: "Available, Sat 10: 12", plus ", <tooltip>" when it has one and
 * ", changed" when it carries a batch edit (the drawing contract).
 */
export const cellA11yLabel = (
  row: MatrixRowMeta, column: MatrixColumnMeta, value: string | null | undefined,
  extra: { tooltip?: string | null; changed?: boolean } = {},
): string => {
  let label = `${row.label ?? ''}, ${column.label ?? ''}: ${value ?? ''}`;
  const tooltip = (extra.tooltip ?? '').trim();
  if (tooltip) label += `, ${tooltip}`;
  if (extra.changed) label += ', changed';
  return label;
};

// ── wave 2 ─────────────────────────────────────────────────────────────────────────────────────

/** The host-state keys of a grid: its selection (a seed) and its batch edits. */
export const selectionStateKey = (gridId: string): string => `${gridId}_selection`;
export const editsStateKey = (gridId: string): string => `${gridId}_edits`;

export const isBatch = (meta: MatrixGridMeta): boolean => (meta.editMode ?? '').trim().toLowerCase() === 'batch';

/** Whether the grid selects cells at all. */
export const selects = (meta: MatrixGridMeta): boolean => normalisedMode(meta.selection) !== 'none';

/** A cell's mark tone (the RING), when it has a known one. */
export const markTone = (cell: MatrixCellMeta | undefined): Tone | undefined => normTone(cell?.mark);

/** Whether a cell is drawn greyed: it does not exist (disabled) or its day is gone (past). */
export const isGreyed = (cell: MatrixCellMeta | undefined, column: MatrixColumnMeta | undefined): boolean =>
  !!cell?.disabled || !!cell?.past || !!column?.past;

/**
 * The fill a cell paints with: the first matching tone rule (evaluated LIVE over the value shown,
 * an edit included) wins over the cell's tone, which wins over its column's.
 */
export const effectiveTone = (
  meta: MatrixGridMeta, row: MatrixRowMeta, column: MatrixColumnMeta, cell: MatrixCellMeta | undefined, value: string | null | undefined,
): Tone | undefined => {
  const fallback = cellTone(cell, column) ?? '';
  if (!(meta.toneRules ?? []).length) return fallback || undefined;
  // a layer's sub-row is `<rowId>\u001f<layerId>`: the rules see the real row
  return normTone(toneByRules(meta.toneRules as never, value, String(row.id ?? '').split(LAYER_SEP)[0], column.id ?? '', fallback));
};

/** A cell's value under the batch edits (the typed value when there is one). */
export const shownValue = (edits: MatrixEdits, row: MatrixRowMeta, column: MatrixColumnMeta, cell: MatrixCellMeta | undefined): string => {
  const edited = edits[row.id ?? '']?.[column.id ?? ''];
  return edited !== undefined ? edited : (cell?.value ?? '');
};

export const isEdited = (edits: MatrixEdits, row: MatrixRowMeta, column: MatrixColumnMeta): boolean =>
  edits[row.id ?? '']?.[column.id ?? ''] !== undefined;

/** The edits held in the host state (`<gridId>_edits`). */
export const editsOf = (state: Record<string, unknown> | null | undefined, gridId: string): MatrixEdits =>
  editsFrom(state?.[editsStateKey(gridId)]);

const asEditableRow = (row: MatrixRowMeta): EditableRow => ({
  id: row.id ?? '', editable: !!row.editable, editor: row.editor ?? null, cells: row.cells ?? [],
});
const asEditableColumn = (column: MatrixColumnMeta): EditableColumn => ({
  id: column.id ?? '', past: !!column.past, editor: column.editor ?? null,
});

/** The rows on screen and the columns, as the editing model (paste) takes them. */
export const editableShape = (meta: MatrixGridMeta, lines: MatrixLine[]): { rows: EditableRow[]; columns: EditableColumn[] } => ({
  rows: rowLines(lines).map((l) => asEditableRow(l.row)),
  columns: (meta.columns ?? []).map(asEditableColumn),
});

/** Whether edits go anywhere: batch mode (the host state) or an editActionId. */
export const editsGoSomewhere = (meta: MatrixGridMeta): boolean => isBatch(meta) || !!(meta.editActionId ?? '').trim();

/** A cell can be edited: an editable row of a grid whose edits go somewhere, the cell neither disabled nor past. */
export const isCellEditable = (meta: MatrixGridMeta, row: MatrixRowMeta, columnIndex: number): boolean => {
  const column = (meta.columns ?? [])[columnIndex];
  if (!column || !row.editable || !editsGoSomewhere(meta) || column.past) return false;
  const cell = row.cells?.[columnIndex];
  return !cell?.disabled && !cell?.past;
};

/** The editor of a cell: its column's, else its row's. */
export const cellEditor = (row: MatrixRowMeta, column: MatrixColumnMeta): MatrixEditor | null =>
  column.editor ?? row.editor ?? null;

/** Whether an editor is numeric (a numeric keyboard / a spinbutton). */
export const isNumericEditor = (editor: MatrixEditor | null | undefined): boolean =>
  editor?.type === 'integer' || editor?.type === 'number';

/** The grid as the selection sees it: the rows on screen, the columns, the cells that do not exist. */
export const selectionShapeOf = (meta: MatrixGridMeta, lines: MatrixLine[]): SelectionShape => {
  const columns = (meta.columns ?? []).map((c) => c.id ?? '');
  const rows: string[] = [];
  const disabled = new Set<string>();
  for (const line of rowLines(lines)) {
    const rowId = line.row.id ?? '';
    if (rows.includes(rowId)) continue;
    rows.push(rowId);
    (line.row.cells ?? []).forEach((cell, i) => { if (cell?.disabled && columns[i] !== undefined) disabled.add(cellKey(rowId, columns[i])); });
  }
  return { rows, columns, disabled };
};

/** A value of an attribute column for a row. */
export const attributeValue = (row: MatrixRowMeta, column: MatrixColumnMeta): string => {
  const v = row.attributes?.[column.id ?? ''];
  return v == null ? '' : String(v);
};

/** The legend entries worth drawing (a label), each a fill swatch or a ring. */
export const legendItems = (meta: MatrixGridMeta): { label: string; tone?: Tone; kind: 'fill' | 'mark' }[] =>
  (meta.legend ?? [])
    .filter((l) => (l.label ?? '').trim())
    .map((l) => ({ label: (l.label ?? '').trim(), tone: normTone(l.tone), kind: (l.kind ?? '').trim().toLowerCase() === 'mark' ? 'mark' : 'fill' }));

/** The label of the "+" header cell. */
export const addColumnLabelOf = (meta: MatrixGridMeta): string => (meta.addColumnLabel ?? '').trim() || 'Add column';

const GLYPHS: Record<string, string> = {
  star: '★', lock: '🔒', unlock: '🔓', check: '✓', ok: '✓', warning: '⚠', alert: '⚠', info: 'ℹ', flag: '⚑', close: '✕', cross: '✕',
  block: '⛔', stop: '⛔', dot: '•', heart: '♥', bolt: '⚡', arrow: '→', up: '↑', down: '↓',
};

/** A wire glyph token as text, for renderers without an icon font: a known token's glyph, else the token itself. */
export const glyphOf = (icon: string | null | undefined): string => {
  const token = (icon ?? '').trim();
  if (!token) return '';
  const bare = token.replace(/^[a-z]+:/i, '').toLowerCase();
  return GLYPHS[bare] ?? token;
};

/** "N selected". */
export const selectedText = (n: number): string => `${n} selected`;

/**
 * The cell under a point of the cells pane (a drag on a phone): `x`/`y` relative to the pane's content,
 * every line `lineHeight` tall, `headerLines` header lines above the first line, columns `cellWidth`
 * wide. Null over a header, a section line or past the edges.
 */
export const cellAtPoint = (
  meta: MatrixGridMeta, lines: MatrixLine[], x: number, y: number,
  geometry: { cellWidth: number; lineHeight: number; headerLines: number },
): { rowId: string; columnId: string } | null => {
  const columns = meta.columns ?? [];
  const index = Math.floor((y - geometry.headerLines * geometry.lineHeight) / geometry.lineHeight);
  const column = Math.floor(x / geometry.cellWidth);
  if (index < 0 || index >= lines.length || column < 0 || column >= columns.length) return null;
  const line = lines[index];
  if (line.kind !== 'row') return null;
  return { rowId: line.row.id ?? '', columnId: columns[column].id ?? '' };
};

/** The next row line below `fromLine` whose cell in `columnIndex` can be edited (Enter moves down). */
export const nextEditableBelow = (meta: MatrixGridMeta, lines: MatrixLine[], fromLine: number, columnIndex: number): number => {
  for (let i = fromLine + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.kind === 'row' && isCellEditable(meta, line.row, columnIndex)) return i;
  }
  return -1;
};

// ── layers (3.4) ───────────────────────────────────────────────────────────────────────────────

/**
 * A row's heading: a layer sub-row of an expanded row names its row once (on the first sub-row) and
 * its layer on each; any other row is its label.
 */
export const rowHeading = (row: MatrixRowMeta): { name: string; layer?: string } => {
  if (!row.layerLabel) return { name: row.label ?? '' };
  return { name: row.layerFirst ? (row.rowLabel ?? '') : '', layer: row.layerLabel };
};

/** The label of a layer toggle and whether it can be pressed (the last layer shown cannot be unticked). */
export const layerToggles = (
  layers: MatrixLayerMeta[], visible: string[],
): { id: string; label: string; on: boolean; locked: boolean }[] =>
  layers.map((l) => {
    const on = visible.includes(l.id);
    return { id: l.id, label: (l.label ?? '').trim() || l.id, on, locked: on && visible.length === 1 };
  });
