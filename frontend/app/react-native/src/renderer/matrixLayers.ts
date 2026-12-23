/**
 * The pure model of a MatrixGrid's LAYERS and date-window paging (3.4) — the React Native / React web
 * renderers' port of libs/mateu `infra/ui/matrixLayers.ts` (the reference), held to the same client
 * corpus `conformance/client/matrix-layers.json`.
 *
 * A grid declares `layers`; each cell carries `values` by layer id (its plain `value` is the FIRST
 * layer's when `values` does not name it). The USER picks the layers shown, on the client:
 * - one layer shown → the grid is drawn as before, each cell showing that layer's value;
 * - several → each row is drawn as one sub-row per shown layer (`<row> · <layer>`), in the layers'
 *   declared order; the row's own children follow its last sub-row.
 * The renderers draw the grid {@link layeredGrid} returns with their ordinary code: the drawn rows
 * have ids of their own, mapped back to (row, layer) by `refs`, so an edit says which layer changed
 * (`_layer` in an immediate edit, `<gridId>_edits_<layerId>` in batch mode) and a selection names the
 * real rows.
 *
 * Pure logic (no react-native import) so it runs under `node --test`.
 */

export interface MatrixLayerEditor { type?: string | null; min?: number | null; max?: number | null; step?: number | null }

export interface MatrixLayer {
  id: string;
  label?: string | null;
  editable?: boolean;
  /** Starts unticked. */
  hidden?: boolean;
  /** Types the layer's cells, over the row's editor. */
  editor?: MatrixLayerEditor | null;
}

export interface LayeredCell { value?: string | null; values?: Record<string, string | null | undefined> | null }

export interface LayeredRow {
  id?: string | null;
  label?: string | null;
  cells?: (LayeredCell | null | undefined)[] | null;
  editable?: boolean;
  editor?: MatrixLayerEditor | null;
  children?: LayeredRow[] | null;
  collapsed?: boolean;
  /** Set on a drawn row: the layer it shows. */
  layerId?: string;
  /** Set on a drawn sub-row of an expanded row: the layer's label. */
  layerLabel?: string;
  /** Set on a drawn sub-row of an expanded row: the row's own label. */
  rowLabel?: string;
  /** Set on a drawn sub-row of an expanded row: whether it is the row's first sub-row. */
  layerFirst?: boolean;
}

export interface LayeredSection { rows?: LayeredRow[] | null }

export interface LayeredGrid { layers?: MatrixLayer[] | null; sections?: LayeredSection[] | null }

/** Which row and layer a drawn row shows. */
export interface LayerRef { rowId: string; layerId: string }

export interface LayeredView<G> {
  /** The grid to draw. */
  grid: G;
  /** Drawn row id → (row, layer); empty when the grid has no layers. */
  refs: Record<string, LayerRef>;
}

/** Separates a row id from a layer id in the id of a drawn sub-row (never sent to the server). */
export const LAYER_SEP = '\u001f';

/** The declared layers with an id, a repeated id keeping its first declaration. */
export const layersOf = (grid: { layers?: MatrixLayer[] | null } | null | undefined): MatrixLayer[] => {
  const seen = new Set<string>();
  return (grid?.layers ?? []).filter((l) => {
    if (!l || typeof l.id !== 'string' || l.id === '' || seen.has(l.id)) return false;
    seen.add(l.id);
    return true;
  });
};

/**
 * The layers shown: the user's stored choice (the ids it names that the grid declares, in the
 * declared order) when it names any; else the layers not `hidden`; else the first. Empty when the
 * grid has no layers.
 */
export const visibleLayers = (layers: MatrixLayer[], stored?: unknown): string[] => {
  if (!layers.length) return [];
  if (Array.isArray(stored)) {
    const chosen = layers.filter((l) => stored.includes(l.id)).map((l) => l.id);
    if (chosen.length) return chosen;
  }
  const shown = layers.filter((l) => !l.hidden).map((l) => l.id);
  return shown.length ? shown : [layers[0].id];
};

/** Ticks or unticks a layer; the last one shown cannot be unticked. Declared order. */
export const toggleLayer = (layers: MatrixLayer[], visible: string[], layerId: string): string[] => {
  if (!layers.some((l) => l.id === layerId)) return visible;
  const on = visible.includes(layerId);
  if (on && visible.length === 1) return visible;
  return layers.filter((l) => (l.id === layerId ? !on : visible.includes(l.id))).map((l) => l.id);
};

/** A cell's value in a layer: its `values` entry, else (for the first layer) its plain value. */
export const layerValue = (cell: LayeredCell | null | undefined, layerId: string, firstLayerId: string): string => {
  const v = cell?.values?.[layerId];
  if (v !== undefined && v !== null) return String(v);
  return layerId === firstLayerId ? String(cell?.value ?? '') : '';
};

/** The grid as drawn for the layers shown (pure: the renderers draw what it returns). */
export const layeredGrid = <G extends LayeredGrid>(grid: G, visible: string[]): LayeredView<G> => {
  const layers = layersOf(grid);
  const shown = layers.filter((l) => visible.includes(l.id));
  if (!layers.length || !shown.length) return { grid, refs: {} };
  const first = layers[0].id;
  const refs: Record<string, LayerRef> = {};
  const cellsIn = (row: LayeredRow, layer: MatrixLayer) =>
    (row.cells ?? []).map((c) => (c ? { ...c, value: layerValue(c, layer.id, first) } : c));
  const asLayer = (row: LayeredRow, layer: MatrixLayer) => ({
    editable: !!row.editable && !!layer.editable,
    editor: layer.editor ?? row.editor ?? null,
    cells: cellsIn(row, layer),
    layerId: layer.id,
  });
  const visit = (row: LayeredRow): LayeredRow[] => {
    const rowId = row.id ?? '';
    const children = (row.children ?? []).flatMap(visit);
    if (shown.length === 1) {
      refs[rowId] = { rowId, layerId: shown[0].id };
      return [{ ...row, ...asLayer(row, shown[0]), children }];
    }
    return shown.map((layer, i) => {
      const id = `${rowId}${LAYER_SEP}${layer.id}`;
      refs[id] = { rowId, layerId: layer.id };
      const last = i === shown.length - 1;
      const layerLabel = layer.label || layer.id;
      return {
        ...row,
        ...asLayer(row, layer),
        id,
        label: `${row.label ?? ''} · ${layerLabel}`,
        rowLabel: row.label ?? '',
        layerLabel,
        layerFirst: i === 0,
        children: last ? children : [],
        collapsed: last ? row.collapsed : false,
      };
    });
  };
  const sections = (grid.sections ?? []).map((s) => ({ ...s, rows: (s.rows ?? []).flatMap(visit) }));
  return { grid: { ...grid, sections } as G, refs };
};

/** The (row, layer) a drawn row shows; a row of a grid without layers is itself, with no layer. */
export const refOfRow = (refs: Record<string, LayerRef>, drawnRowId: string): { rowId: string; layerId?: string } =>
  refs[drawnRowId] ?? { rowId: drawnRowId };

// ── edits ──────────────────────────────────────────────────────────────────────────────────────

export type LayerEdits = Record<string, Record<string, string>>;

/** The page-state key a layer's batch edits travel under: `<gridId>_edits_<layerId>`. */
export const layerEditsKey = (gridId: string, layerId: string): string => `${gridId}_edits_${layerId}`;

const editsIn = (raw: unknown): LayerEdits => {
  const out: LayerEdits = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [rowId, cols] of Object.entries(raw as Record<string, unknown>)) {
    if (!cols || typeof cols !== 'object' || Array.isArray(cols)) continue;
    for (const [columnId, v] of Object.entries(cols as Record<string, unknown>)) {
      if (v === undefined || v === null) continue;
      (out[rowId] ??= {})[columnId] = String(v);
    }
  }
  return out;
};

/** The batch edits as drawn (drawn row id → column → value), read from each shown layer's state key. */
export const drawnEdits = (refs: Record<string, LayerRef>, stateOf: (key: string) => unknown, gridId: string): LayerEdits => {
  const out: LayerEdits = {};
  const byLayer = new Map<string, LayerEdits>();
  for (const [drawn, ref] of Object.entries(refs)) {
    if (!byLayer.has(ref.layerId)) byLayer.set(ref.layerId, editsIn(stateOf(layerEditsKey(gridId, ref.layerId))));
    const row = byLayer.get(ref.layerId)![ref.rowId];
    if (row && Object.keys(row).length) out[drawn] = { ...row };
  }
  return out;
};

/**
 * Drawn edits back by layer (layer id → row id → column → value), for every layer shown — a layer
 * with no edits left maps to `{}`. Edits of layers not shown are not touched (they stay in the state).
 */
export const editsByLayer = (refs: Record<string, LayerRef>, edits: LayerEdits): Record<string, LayerEdits> => {
  const out: Record<string, LayerEdits> = {};
  for (const ref of Object.values(refs)) out[ref.layerId] ??= {};
  for (const [drawn, cols] of Object.entries(edits ?? {})) {
    const ref = refs[drawn];
    if (!ref || !cols || !Object.keys(cols).length) continue;
    out[ref.layerId][ref.rowId] = { ...(out[ref.layerId][ref.rowId] ?? {}), ...cols };
  }
  return out;
};

/**
 * The host-state writes a change of drawn edits makes: one `{ key, value }` per shown layer whose
 * edits changed, the stored edits of rows not drawn now (filtered out) kept as they were.
 */
export const layerEditWrites = (
  refs: Record<string, LayerRef>, stateOf: (key: string) => unknown, gridId: string, next: LayerEdits,
): { key: string; value: LayerEdits }[] => {
  const before = editsByLayer(refs, drawnEdits(refs, stateOf, gridId));
  const out: { key: string; value: LayerEdits }[] = [];
  for (const [layerId, edits] of Object.entries(editsByLayer(refs, next))) {
    if (JSON.stringify(edits) === JSON.stringify(before[layerId])) continue;
    const key = layerEditsKey(gridId, layerId);
    const merged: LayerEdits = { ...editsIn(stateOf(key)) };
    for (const rowId of Object.keys(before[layerId] ?? {})) delete merged[rowId];
    Object.assign(merged, edits);
    out.push({ key, value: merged });
  }
  return out;
};

/** The parameters of an immediate edit or a cell action: the real row, and the layer when there is one. */
export const cellActionParameters = (
  refs: Record<string, LayerRef>, drawnRowId: string, columnId: string | undefined, value: string,
): Record<string, unknown> => {
  const ref = refOfRow(refs, drawnRowId);
  return { _rowId: ref.rowId, _columnId: columnId, _value: value, ...(ref.layerId ? { _layer: ref.layerId } : {}) };
};

// ── selection ──────────────────────────────────────────────────────────────────────────────────

export interface LayerSelectionEntry { rowId: string; columnIds: string[] }

/**
 * A selection over drawn rows as it travels: the real row ids, each once (in the order first met),
 * with the columns of all its sub-rows (in the order met, each once). A selection names cells, not
 * layers.
 */
export const selectionOfRows = (refs: Record<string, LayerRef>, entries: LayerSelectionEntry[]): LayerSelectionEntry[] => {
  const out: LayerSelectionEntry[] = [];
  const byRow = new Map<string, LayerSelectionEntry>();
  for (const e of entries ?? []) {
    const rowId = refOfRow(refs, e.rowId).rowId;
    let entry = byRow.get(rowId);
    if (!entry) {
      entry = { rowId, columnIds: [] };
      byRow.set(rowId, entry);
      out.push(entry);
    }
    for (const c of e.columnIds ?? []) if (!entry.columnIds.includes(c)) entry.columnIds.push(c);
  }
  return out;
};

/** A stored selection (real rows) over the drawn rows: every sub-row of a selected row's cell. */
export const selectionOnDrawnRows = (refs: Record<string, LayerRef>, entries: unknown): LayerSelectionEntry[] => {
  if (!Array.isArray(entries)) return [];
  const drawnOf = new Map<string, string[]>();
  for (const [drawn, ref] of Object.entries(refs)) drawnOf.set(ref.rowId, [...(drawnOf.get(ref.rowId) ?? []), drawn]);
  const out: LayerSelectionEntry[] = [];
  for (const e of entries as LayerSelectionEntry[]) {
    if (typeof e?.rowId !== 'string' || !Array.isArray(e.columnIds)) continue;
    for (const drawn of drawnOf.get(e.rowId) ?? [e.rowId]) out.push({ rowId: drawn, columnIds: e.columnIds.filter((c) => typeof c === 'string') });
  }
  return out;
};

// ── window paging ──────────────────────────────────────────────────────────────────────────────

export type WindowDirection = 'previous' | 'next';

/** Whether the grid draws « / » (it declares a window action). */
export const hasWindow = (grid: { windowActionId?: string | null } | null | undefined): boolean => !!grid?.windowActionId;

/** The parameters of the window action: the direction, and the window start when the grid has one. */
export const windowParameters = (
  grid: { windowStart?: string | null } | null | undefined, direction: WindowDirection,
): Record<string, unknown> => ({ _direction: direction, ...(grid?.windowStart ? { _windowStart: grid.windowStart } : {}) });

// ── the user's choice (web: localStorage) ──────────────────────────────────────────────────────

/** The localStorage entry holding every grid's layer choice: `{ gridId: [layerId…] }`. */
export const LAYER_PREFS_KEY = 'mateu-matrix-layers';

export interface KeyValue { getItem(key: string): string | null; setItem(key: string, value: string): void }

const readAll = (storage: KeyValue | null | undefined): Record<string, unknown> => {
  try {
    const parsed = JSON.parse(storage?.getItem(LAYER_PREFS_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

/** The layers the user last chose for a grid (undefined when none stored or storage unavailable). */
export const readLayerChoice = (storage: KeyValue | null | undefined, gridId: string): string[] | undefined => {
  const v = readAll(storage)[gridId];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined;
};

/** Remembers the layers chosen for a grid (silently does nothing when storage is unavailable). */
export const writeLayerChoice = (storage: KeyValue | null | undefined, gridId: string, visible: string[]): void => {
  if (!storage) return;
  const all = readAll(storage);
  all[gridId] = [...visible];
  try {
    storage.setItem(LAYER_PREFS_KEY, JSON.stringify(all));
  } catch {
    // private mode: the choice lasts this page
  }
};

/** The browser's localStorage, or null where there is none (a device, SSR). */
export const browserStorage = (): KeyValue | null => {
  try {
    return (globalThis as { localStorage?: KeyValue }).localStorage ?? null;
  } catch {
    return null;
  }
};
