import React from 'react';
import { PanResponder, Platform, ScrollView, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { MateuButton, MIcon, OutlinedInput } from '../ui/controls';
import { TouchableOpacity } from '../ui/Touchable';
import { Text, TextInput } from '../ui/Text';
import { materialIconOf } from '../ui/wireIcons';
import { useViewController } from './MateuViewHost';
import { theme, themed } from '../theme';
import { buttonA11y, fieldA11y, toggleA11y } from '../a11y/a11y';
import { uiLocale } from '../core/money';
import { confirmationOf } from '../core/actionConfirmation';
import {
  addColumnLabelOf, attributeValue, cellA11yLabel, cellAtPoint, cellEditor, cellParameters, cellTone, editsOf,
  editsStateKey, effectiveTone, glyphOf, groupHeaders, initialCollapsed, isActionableLink, isBatch, isCellEditable,
  isEdited, isGreyed, isNumericEditor, legendItems, markTone, matrixLines, nextEditableBelow,
  layerToggles, rowHeading, selectedText, selectionShapeOf, selectionStateKey, selects, shouldCommit, shownValue, toggleSection,
  selectionActionParameters, selectionBarItems, selectionConfirmationMessage, type MatrixColumnMeta, type MatrixGridMeta,
  type MatrixLine, type MatrixRowMeta, type Tone, type MatrixSelectionActionMeta,
} from './matrixGrid';
import { drawnNumber,
  acceptValue, cellKey, emptySelection, normalisedMode, selectClick, selectDrag, selectedCount, selectExtend,
  selectionEntries, selectionFromEntries, selectToggle, withEdit, type CellRef, type MatrixEdits, type MatrixSelection,
} from './matrixModel';
import {
  cellActionParameters, drawnEdits, hasWindow, layeredGrid, layerEditWrites, layersOf, selectionOfRows, selectionOnDrawnRows,
  toggleLayer, visibleLayers, windowParameters, type LayerRef, type WindowDirection,
} from './matrixLayers';

const CELL_W = 72;
const LABEL_W = 140;
const ATTR_W = 80;
const LINE_H = 36;
const INDENT = 16;

const TONE_BG: Record<Tone, string> = themed(() => ({
  info: theme.infoBg, success: theme.successBg, warning: theme.warningBg, danger: theme.dangerBg, neutral: theme.background,
}));
const TONE_INK: Record<Tone, string> = themed(() => ({
  info: theme.info, success: theme.success, warning: theme.warning, danger: theme.danger, neutral: theme.ink,
}));

type Json = Record<string, unknown>;
interface Editing { lineIndex: number; columnIndex: number; text: string; invalid: boolean }

/**
 * Matrix grid (wire `MatrixGrid`): a FIXED left column with the row labels (and the attribute
 * columns) next to a horizontal ScrollView holding the column headers and the cells — every line has
 * the same fixed height so the two halves stay aligned. Flattening, spans, tones, the commit rule and
 * the wave 2 helpers live in `matrixGrid.ts`; selection and editing rules in `matrixModel.ts` (the
 * client corpora).
 *
 * Drawing contract (design/backoffice-components.md "Wave 2 — as built"), in a phone's idiom:
 *  - fill = tone (a live tone rule wins), mark = a 2px ring in the mark tone, icon before the value,
 *    a tooltip read with the cell's name and shown on the info line when the cell is tapped;
 *    disabled cells are blank and greyed, past cells greyed; an edited (batch) value in italics with a dot;
 *  - sub-rows indented and shaded under a parent whose label is a toggle (expanded state);
 *  - selection: a LONG PRESS starts selecting (that cell), then taps extend (range modes) or toggle
 *    (cell mode) and a drag from the long-pressed cell extends to the cell under the finger; a
 *    "Selection" bar shows "N selected", the selection actions (run with `_selection`) and Clear.
 *    `<gridId>_selection` is written into the host state as a SEED (never dirty);
 *  - editing: a tap opens the editor (numeric keyboard for integer/number); submit commits and moves
 *    down, a refused value keeps it open and marked invalid; immediate mode runs `editActionId`,
 *    batch mode writes `<gridId>_edits` (an ordinary edit: dirty when the page tracks it);
 *  - row filter "Filter rows", legend, attribute columns, the add-column header button;
 *  - layers (3.4): a "Layers" group of toggles (checked state; the last one shown stays on), the
 *    grid drawn is `layeredGrid`'s (one sub-row per layer shown, mapped back to (row, layer)), each
 *    layer's batch edits under `<gridId>_edits_<layerId>`, `_layer` with an edit; the choice is kept
 *    per grid on the device (`session.matrixLayers`); « / » run `windowActionId` (`_direction`, `_windowStart`).
 * Paste (TSV) is a keyboard gesture of the web renderers and is not offered here.
 */
export function MatrixGridRenderer({ id, metadata, state }: { id?: string; metadata: Record<string, unknown>; state?: Json | null }) {
  const controller = useViewController();
  const meta = metadata as MatrixGridMeta;
  const gridId = id || String(metadata['id'] ?? '');
  const columns = meta.columns ?? [];
  const attributeColumns = meta.attributeColumns ?? [];
  const batch = isBatch(meta);
  const mode = normalisedMode(meta.selection);
  const hostState = (): Json => ({ ...(state ?? {}), ...controller.currentComponentState });

  // layers: the user's choice (kept per grid on the device), the grid as drawn for it
  const layerPrefs = controller.session?.matrixLayers;
  const layers = layersOf(meta);
  const [visible, setVisible] = React.useState<string[]>(() => visibleLayers(layers, layerPrefs?.get(gridId)));
  React.useEffect(() => layerPrefs?.subscribe(() => {
    const stored = layerPrefs.get(gridId);
    if (stored) setVisible(visibleLayers(layersOf(meta), stored));
  }), [layerPrefs, gridId]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = React.useMemo(() => layeredGrid(meta, visible), [metadata, visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const drawn = view.grid;
  const refs: Record<string, LayerRef> = view.refs;
  const layered = Object.keys(refs).length > 0;
  const readEdits = (r: Record<string, LayerRef> = refs): MatrixEdits =>
    Object.keys(r).length ? drawnEdits(r, (k) => hostState()[k], gridId) : editsOf(hostState(), gridId);
  const readSelection = (r: Record<string, LayerRef> = refs): MatrixSelection => {
    const stored = hostState()[selectionStateKey(gridId)];
    return selectionFromEntries(Object.keys(r).length ? selectionOnDrawnRows(r, stored) : stored);
  };

  const [collapsed, setCollapsed] = React.useState<Set<string>>(() => initialCollapsed(drawn));
  const [overrides, setOverrides] = React.useState<Record<string, string>>({});
  const [editing, setEditing] = React.useState<Editing | null>(null);
  const [edits, setEdits] = React.useState<MatrixEdits>(() => readEdits());
  const [selection, setSelection] = React.useState<MatrixSelection>(() => readSelection());
  const [selecting, setSelecting] = React.useState(false);
  const [filter, setFilter] = React.useState('');
  const [info, setInfo] = React.useState('');
  const committing = React.useRef(false);

  // A new grid from the server is the truth again: drop the local overrides and the open editor,
  // and read the selection and the edits back from the host state.
  const firstRun = React.useRef(true);
  React.useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    // a new grid (a paged window) keeps the user's layers, only those it still declares
    const nextVisible = visibleLayers(layersOf(meta), visible);
    const nextRefs = layeredGrid(meta, nextVisible).refs;
    if (nextVisible.join('\u0000') !== visible.join('\u0000')) setVisible(nextVisible);
    setCollapsed(initialCollapsed(layeredGrid(meta, nextVisible).grid));
    setOverrides({});
    setEditing(null);
    setEdits(readEdits(nextRefs));
    const kept = readSelection(nextRefs);
    setSelection(kept);
    setSelecting(kept.cells.size > 0);
  }, [metadata]); // eslint-disable-line react-hooks/exhaustive-deps

  const showLayers = (next: string[]) => {
    if (next === visible) return;
    const nextRefs = layeredGrid(meta, next).refs;
    setVisible(next);
    setEditing(null);
    setEdits(readEdits(nextRefs));
    setSelection(readSelection(nextRefs));
    if (gridId) layerPrefs?.set(gridId, next);
  };
  const page = (direction: WindowDirection) => {
    if ((meta.windowActionId ?? '').trim()) void controller.runAction(meta.windowActionId!, windowParameters(meta, direction));
  };

  const groups = groupHeaders(columns);
  const lines = matrixLines(drawn, collapsed, meta.rowFilter ? filter : '');
  const shape = selectionShapeOf(meta, lines);
  /** The selection as it travels: real row ids (a layered grid's sub-rows merge into their row). */
  const travelling = (drawnEntries: ReturnType<typeof selectionEntries>) => layered ? selectionOfRows(refs, drawnEntries) : drawnEntries;
  const entries = travelling(selectionEntries(shape, selection));
  const count = selectedCount(entries);
  /** A selection action: its parameters with the selection, after its question if it asks one. */
  const runSelectionAction = async (a: MatrixSelectionActionMeta) => {
    if (a.confirmation) {
      const texts = confirmationOf(
        { id: a.actionId, confirmationRequired: true, confirmationTexts: { ...a.confirmation, message: selectionConfirmationMessage(a.confirmation.message, count) } },
        { label: a.label ?? undefined, count });
      if (texts && !(await controller.session.confirmAction(texts))) return;
    }
    await controller.runAction(String(a.actionId), selectionActionParameters(a, entries));
  };
  const headerLines = groups.length > 0 ? 2 : 1;
  const localKey = (row: MatrixRowMeta, column: MatrixColumnMeta) => `${row.id ?? ''}::${column.id ?? ''}`;

  // ── selection ─────────────────────────────────────────────────────────────────────────────────
  const applySelection = (next: MatrixSelection) => {
    setSelection(next);
    const nextEntries = travelling(selectionEntries(shape, next));
    setSelecting(nextEntries.length > 0);
    // a SEED: travels with every action of the host, never makes the page dirty
    if (gridId) controller.currentComponentState[selectionStateKey(gridId)] = nextEntries;
    if ((meta.selectionActionId ?? '').trim()) void controller.runAction(meta.selectionActionId!, { _selection: nextEntries }, true);
  };
  const ref = (row: MatrixRowMeta, column: MatrixColumnMeta): CellRef => ({ rowId: row.id ?? '', columnId: column.id ?? '' });
  const startSelecting = (cell: CellRef) => {
    dragFrom.current = cell;
    setDragArmed(true); // the scroll view holds still while the finger may drag a selection
    applySelection(selectClick(shape, mode, selection, cell));
  };
  const disarm = () => { dragFrom.current = null; setDragArmed(false); };
  const tapWhileSelecting = (cell: CellRef) =>
    applySelection(mode === 'cell' ? selectToggle(shape, mode, selection, cell) : selectExtend(shape, mode, selection, cell));

  // a drag that follows the long press extends the selection to the cell under the finger
  const dragFrom = React.useRef<CellRef | null>(null);
  const dragging = React.useRef<CellRef | null>(null);
  const dragTo = React.useRef<string>('');
  const [dragArmed, setDragArmed] = React.useState(false);
  const disarmRef = React.useRef(() => {});
  disarmRef.current = disarm;
  const live = React.useRef({ lines, selection, shape });
  live.current = { lines, selection, shape };
  const pan = React.useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: () => !!dragFrom.current && mode !== 'cell',
    // granted before the pressed cell is terminated (whose press-out disarms the long press)
    onPanResponderGrant: () => { dragging.current = dragFrom.current; },
    onPanResponderMove: (e: GestureResponderEvent) => {
      const from = dragging.current;
      if (!from) return;
      const to = cellAtPoint(meta, live.current.lines, e.nativeEvent.locationX, e.nativeEvent.locationY,
        { cellWidth: CELL_W, lineHeight: LINE_H, headerLines });
      if (!to || cellKey(to.rowId, to.columnId) === dragTo.current) return;
      dragTo.current = cellKey(to.rowId, to.columnId);
      applySelection(selectDrag(live.current.shape, mode, emptySelection(), from, to));
    },
    onPanResponderRelease: () => { dragging.current = null; dragTo.current = ''; disarmRef.current(); },
    onPanResponderTerminate: () => { dragging.current = null; dragTo.current = ''; disarmRef.current(); },
  }), [metadata, mode, headerLines]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── editing ───────────────────────────────────────────────────────────────────────────────────
  const commit = (lineIndex: number, columnIndex: number, text: string, moveDown: boolean) => {
    if (committing.current) return; // submit is followed by blur: one commit only
    const line = lines[lineIndex];
    const column = columns[columnIndex];
    if (!line || line.kind !== 'row' || !column) { setEditing(null); return; }
    const row = line.row;
    const cell = row.cells?.[columnIndex];
    const accepted = acceptValue(cellEditor(row, column), text);
    if (!accepted.ok) {
      // a refused value keeps the editor open, marked invalid
      setEditing({ lineIndex, columnIndex, text, invalid: true });
      return;
    }
    committing.current = true;
    if (batch) {
      const next = withEdit(edits, row.id ?? '', column.id ?? '', accepted.value, cell?.value ?? '');
      setEdits(next);
      if (gridId && layered) {
        // each layer's edits travel under a key of their own: <gridId>_edits_<layerId>
        for (const w of layerEditWrites(refs, (k) => hostState()[k], gridId, next)) controller.putState(w.key, w.value);
      } else if (gridId) controller.putState(editsStateKey(gridId), next);
    } else {
      const previous = overrides[localKey(row, column)] ?? cell?.value ?? '';
      if (shouldCommit(meta, previous, accepted.value)) {
        setOverrides((prev) => ({ ...prev, [localKey(row, column)]: accepted.value }));
        void controller.runAction(meta.editActionId!, layered
          ? cellActionParameters(refs, row.id ?? '', column.id ?? '', accepted.value)
          : { ...cellParameters(row, column, accepted.value) });
      }
    }
    const below = moveDown ? nextEditableBelow(meta, lines, lineIndex, columnIndex) : -1;
    if (below >= 0) {
      const nextRow = (lines[below] as Extract<MatrixLine, { kind: 'row' }>).row;
      setEditing({ lineIndex: below, columnIndex, text: valueOf(nextRow, columnIndex), invalid: false });
    } else setEditing(null);
    setTimeout(() => { committing.current = false; }, 0);
  };
  const valueOf = (row: MatrixRowMeta, columnIndex: number): string => {
    const column = columns[columnIndex];
    const cell = row.cells?.[columnIndex];
    return batch ? shownValue(edits, row, column, cell) : (overrides[localKey(row, column)] ?? cell?.value ?? '');
  };

  const header = (text: string, width: number, key: string) => (
    <View key={key} style={[styles.headerCell, { width }]}>
      <Text accessibilityRole="header" numberOfLines={1} style={styles.headerText}>{text}</Text>
    </View>
  );
  const shade = (line: MatrixLine) => line.kind === 'row' && (line.depth ?? 0) > 0 ? styles.child : null;
  const iconOf = (token: string | null | undefined, color: string) => {
    if (!(token ?? '').trim()) return null;
    const material = materialIconOf(token);
    return material
      ? <MIcon name={material} size={14} color={color} />
      : <Text style={[styles.glyph, { color }]}>{glyphOf(token)}</Text>;
  };

  /** A row's heading: a layer sub-row names its row on the first sub-row and its layer on each. */
  const heading = (row: MatrixRowMeta, labelStyle: unknown) => {
    const h = rowHeading(row);
    return (
      <Text numberOfLines={1} style={labelStyle as never}>
        {h.name}
        {h.layer ? <Text style={styles.layerLabel}>{h.name ? ` ${h.layer}` : h.layer}</Text> : null}
      </Text>
    );
  };

  const legend = legendItems(meta);
  const addLabel = addColumnLabelOf(meta);

  const toggles = layerToggles(layers, visible);
  const paging = hasWindow(meta);
  const windowLabel = (meta.windowLabel ?? '').trim();

  return (
    <View style={styles.wrapper}>
      {(toggles.length > 1 || paging) && (
        <View style={styles.toolbar}>
          {toggles.length > 1 && (
            <View accessibilityRole={'group' as never} accessibilityLabel="Layers" style={styles.layers}>
              <Text style={styles.toolbarLabel} importantForAccessibility="no">Layers</Text>
              {toggles.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  {...toggleA11y(t.on, { disabled: t.locked })}
                  accessibilityLabel={t.label}
                  style={[styles.layerToggle, t.on && styles.layerToggleOn]}
                  onPress={() => showLayers(toggleLayer(layers, visible, t.id))}
                >
                  <MIcon name={t.on ? 'checkbox-marked' : 'checkbox-blank-outline'} size={16} color={t.on ? theme.primary : theme.muted} />
                  <Text style={[styles.layerText, t.on && styles.bold]}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          {paging && (
            <View accessibilityRole={'group' as never} accessibilityLabel={windowLabel || 'Period'} style={styles.layers}>
              <TouchableOpacity {...buttonA11y({ label: 'Previous period' })} style={styles.windowButton} onPress={() => page('previous')}>
                <Text style={styles.windowArrow}>«</Text>
              </TouchableOpacity>
              {!!windowLabel && <Text accessibilityLiveRegion="polite" style={styles.windowLabel}>{windowLabel}</Text>}
              <TouchableOpacity {...buttonA11y({ label: 'Next period' })} style={styles.windowButton} onPress={() => page('next')}>
                <Text style={styles.windowArrow}>»</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}
      {meta.rowFilter && (
        <OutlinedInput
          label="Filter rows"
          value={filter}
          onChangeText={setFilter}
          dense
          a11y={fieldA11y({ label: 'Filter rows' })}
          style={styles.filter}
        />
      )}

      {count > 0 && (
        <View accessible={false} accessibilityRole="toolbar" accessibilityLabel="Selection" style={styles.selectionBar}>
          <Text accessibilityLiveRegion="polite" style={styles.selectionText}>{selectedText(count)}</Text>
          {/* a group has no menu on a phone: its actions are buttons that say the group */}
          {selectionBarItems(meta.selectionActions).flatMap((item) => item.kind === 'action' ? [item.action] : item.actions).map((a, i) => (
            <MateuButton
              key={`${a.actionId}-${i}`}
              label={(a.group ?? '').trim() ? `${a.group!.trim()} · ${a.label || a.actionId!}` : a.label || a.actionId!}
              icon={materialIconOf(a.icon)}
              compact
              buttonStyle="secondary"
              onPress={() => void runSelectionAction(a)}
            />
          ))}
          <MateuButton label="Clear selection" compact buttonStyle="tertiary" onPress={() => applySelection(emptySelection())} />
        </View>
      )}

      <View style={styles.grid}>
        {/* Fixed left part: row header + row labels / section toggles + attribute columns */}
        <View>
          {groups.length > 0 && <View style={[styles.headerCell, { width: LABEL_W + attributeColumns.length * ATTR_W }]} />}
          <View style={styles.rowFlex}>
            {header(meta.rowHeaderLabel ?? '', LABEL_W, 'rowHeader')}
            {attributeColumns.map((c, i) => header(c.label ?? '', ATTR_W, `a${c.id ?? i}`))}
          </View>
          {lines.map((line) => {
            if (line.kind === 'section') {
              return (
                <TouchableOpacity
                  key={line.key}
                  {...buttonA11y({ label: line.header ? `${line.title}, ${line.header}` : line.title, expanded: !line.collapsed })}
                  style={[styles.line, styles.section, { width: LABEL_W + attributeColumns.length * ATTR_W }]}
                  onPress={() => setCollapsed((prev) => toggleSection(prev, line.key))}
                >
                  <View style={styles.sectionHead}>
                    <MIcon name={line.collapsed ? 'chevron-right' : 'chevron-down'} size={18} />
                    <Text numberOfLines={1} style={styles.sectionText}>{line.title}</Text>
                    {!!line.header && <Text numberOfLines={1} style={styles.sectionHeader}>{line.header}</Text>}
                  </View>
                </TouchableOpacity>
              );
            }
            const depth = line.depth ?? 0;
            const labelStyle = [styles.labelText, line.row.emphasis && styles.bold];
            return (
              <View key={line.key} style={[styles.rowFlex, shade(line)]}>
                {line.toggleKey ? (
                  <TouchableOpacity
                    {...buttonA11y({ label: line.row.label ?? '', expanded: !!line.expanded })}
                    style={[styles.line, styles.label, { width: LABEL_W, paddingLeft: 4 + depth * INDENT }]}
                    onPress={() => setCollapsed((prev) => toggleSection(prev, line.toggleKey!))}
                  >
                    <View style={styles.sectionHead}>
                      <MIcon name={line.expanded ? 'chevron-down' : 'chevron-right'} size={16} />
                      {heading(line.row, labelStyle)}
                    </View>
                  </TouchableOpacity>
                ) : (
                  <View accessible={!!line.row.layerLabel} accessibilityLabel={line.row.layerLabel ? line.row.label ?? '' : undefined}
                    style={[styles.line, styles.label, { width: LABEL_W, paddingLeft: 8 + depth * INDENT }]}>
                    {heading(line.row, labelStyle)}
                  </View>
                )}
                {attributeColumns.map((c, i) => (
                  <View key={c.id ?? i} accessible accessibilityLabel={`${line.row.label ?? ''}, ${c.label ?? ''}: ${attributeValue(line.row, c)}`}
                    style={[styles.line, styles.attribute]}>
                    <Text numberOfLines={1} style={styles.attributeText}>{attributeValue(line.row, c)}</Text>
                  </View>
                ))}
              </View>
            );
          })}
        </View>

        {/* Scrollable cells */}
        <ScrollView horizontal style={{ flex: 1 }} scrollEnabled={!dragArmed}>
          <View {...pan.panHandlers}>
            {groups.length > 0 && (
              <View style={styles.rowFlex}>
                {groups.map((g) => header(g.label, g.span * CELL_W, `g${g.start}`))}
              </View>
            )}
            <View style={styles.rowFlex}>
              {columns.map((c, i) => {
                const tone = cellTone(undefined, c);
                return (
                  <View key={c.id ?? i} style={[styles.headerCell, { width: CELL_W }, tone && { backgroundColor: TONE_BG[tone] }, c.past && styles.pastHeader]}>
                    <Text accessibilityRole="header" numberOfLines={1} style={styles.headerText}>{c.label ?? ''}</Text>
                  </View>
                );
              })}
              {(meta.addColumnActionId ?? '').trim() ? (
                <TouchableOpacity
                  {...buttonA11y({ label: addLabel })}
                  style={[styles.headerCell, styles.addColumn]}
                  onPress={() => void controller.runAction(meta.addColumnActionId!)}
                >
                  <MIcon name="plus" size={18} color={theme.primary} />
                </TouchableOpacity>
              ) : null}
            </View>
            {lines.map((line, lineIndex) => {
              if (line.kind === 'section') return <View key={line.key} style={[styles.line, styles.section, { width: columns.length * CELL_W }]} />;
              const row = line.row;
              return (
                <View key={line.key} style={[styles.rowFlex, shade(line)]}>
                  {columns.map((column, ci) => {
                    const cell = row.cells?.[ci];
                    const key = localKey(row, column);
                    const isEditing = editing?.lineIndex === lineIndex && editing.columnIndex === ci;
                    const value = isEditing ? editing!.text : valueOf(row, ci);
                    const changed = batch && isEdited(edits, row, column);
                    const greyed = isGreyed(cell, column);
                    const tone = effectiveTone(meta, row, column, cell, value);
                    const mark = markTone(cell);
                    const toneStyle = tone && !cell?.disabled ? { backgroundColor: TONE_BG[tone] } : greyed ? styles.greyed : null;
                    const markStyle = mark ? { borderWidth: 2, borderColor: TONE_INK[mark] } : null;
                    const selected = selection.cells.has(cellKey(row.id ?? '', column.id ?? ''));
                    const label = cellA11yLabel(row, column, cell?.disabled ? '' : value, { tooltip: cell?.tooltip, changed });
                    const editable = isCellEditable(meta, row, ci);
                    if (isEditing) {
                      const editor = cellEditor(row, column);
                      const numeric = isNumericEditor(editor);
                      const keyboard = !numeric ? 'default'
                        : editor?.type === 'integer' && editor.min != null && editor.min >= 0 ? 'number-pad'
                          : Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric';
                      return (
                        <View key={key} style={[styles.line, styles.cell, toneStyle]}>
                          <TextInput
                            autoFocus
                            selectTextOnFocus // a spreadsheet's edit: typing replaces the old value
                            {...fieldA11y({ label: `${row.label ?? ''}, ${column.label ?? ''}`, error: editing!.invalid ? 'not accepted' : undefined })}
                            aria-invalid={editing!.invalid}
                            keyboardType={keyboard}
                            value={editing!.text}
                            onChangeText={(text) => setEditing({ lineIndex, columnIndex: ci, text, invalid: false })}
                            onSubmitEditing={() => commit(lineIndex, ci, editing!.text, true)}
                            onBlur={() => commit(lineIndex, ci, editing!.text, false)}
                            blurOnSubmit={false}
                            returnKeyType="next"
                            style={[styles.input, editing!.invalid && styles.inputInvalid]}
                          />
                        </View>
                      );
                    }
                    const link = isActionableLink(meta, cell);
                    const ink = greyed ? theme.faint : tone && (cell?.tone || (meta.toneRules ?? []).length) ? TONE_INK[tone] : theme.ink;
                    // an editable figure of 10,000 or more is read with its marks; what is held stays bare
                    const shown = editable ? drawnNumber(String(value ?? ''), cellEditor(row, column), uiLocale()) : value;
                    const content = cell?.disabled ? null : (
                      <View style={styles.cellContent}>
                        {iconOf(cell?.icon, ink)}
                        <Text numberOfLines={1} style={[styles.cellText, { color: ink }, row.emphasis && styles.bold, link && styles.link, changed && styles.changed]}>
                          {shown}
                        </Text>
                        {changed && <View style={styles.changedDot} />}
                      </View>
                    );
                    const overlay = selected ? <View pointerEvents="none" style={styles.selected} /> : null;
                    const ref0 = ref(row, column);
                    const canSelect = mode !== 'none' && !cell?.disabled;
                    const edit = editable ? () => setEditing({ lineIndex, columnIndex: ci, text: valueOf(row, ci), invalid: false }) : undefined;
                    const press = selecting && canSelect ? () => tapWhileSelecting(ref0)
                      : link ? () => void controller.runAction(meta.cellActionId!, layered
                        ? cellActionParameters(refs, row.id ?? '', column.id ?? '', value)
                        : { ...cellParameters(row, column, value) })
                        : edit ?? (cell?.tooltip ? () => setInfo(`${row.label ?? ''}, ${column.label ?? ''}: ${cell.tooltip}`) : undefined);
                    const longPress = canSelect ? () => startSelecting(ref0) : link ? edit : undefined;
                    const cellStyle = [styles.line, styles.cell, toneStyle, markStyle];
                    if (press || longPress) {
                      return (
                        <TouchableOpacity
                          key={key}
                          {...buttonA11y({
                            label,
                            role: link && !selecting ? 'link' : 'button',
                            selected: mode !== 'none' ? selected : undefined,
                            disabled: cell?.disabled ? true : undefined,
                            hint: selecting ? (mode === 'cell' ? 'Toggles the cell' : 'Extends the selection')
                              : [edit ? 'Edit' : '', canSelect ? 'Long press to select' : ''].filter(Boolean).join('. ') || undefined,
                          })}
                          style={cellStyle}
                          onPress={press}
                          onLongPress={longPress}
                          onPressOut={dragArmed ? disarm : undefined}
                        >
                          {content}
                          {overlay}
                        </TouchableOpacity>
                      );
                    }
                    return (
                      <View key={key} accessible accessibilityLabel={label}
                        accessibilityState={cell?.disabled ? { disabled: true } : undefined} style={cellStyle}>
                        {content}
                        {overlay}
                      </View>
                    );
                  })}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {!!info && (
        <TouchableOpacity {...buttonA11y({ label: info, hint: 'Dismiss' })} onPress={() => setInfo('')} style={styles.info}>
          <MIcon name="information-outline" size={16} color={theme.muted} />
          <Text style={styles.infoText}>{info}</Text>
        </TouchableOpacity>
      )}

      {legend.length > 0 && (
        <View accessibilityLabel="Legend" accessibilityRole={'list' as never} style={styles.legend}>
          {legend.map((item, i) => (
            <View key={i} accessible accessibilityLabel={item.label} style={styles.legendItem}>
              <View style={[
                styles.swatch,
                item.kind === 'mark'
                  ? { borderWidth: 2, borderColor: item.tone ? TONE_INK[item.tone] : theme.ink }
                  : { backgroundColor: item.tone ? TONE_BG[item.tone] : theme.background, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
              ]} />
              <Text style={styles.legendText}>{item.label}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  wrapper: { gap: 8 },
  grid: {
    flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, borderRadius: theme.radiusSm,
    overflow: 'hidden', backgroundColor: theme.white,
  },
  filter: { maxWidth: 320 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  layers: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  toolbarLabel: { fontSize: 14, fontWeight: '700', color: theme.ink, marginRight: 2 },
  layerToggle: {
    flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32, paddingHorizontal: 10, borderRadius: 16,
    borderWidth: 1, borderColor: theme.border, backgroundColor: theme.white,
  },
  layerToggleOn: { borderColor: theme.primary, backgroundColor: theme.primaryContainer },
  layerText: { fontSize: 14, color: theme.ink },
  layerLabel: { color: theme.muted, fontWeight: '400' },
  windowButton: {
    minWidth: 40, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radiusSm,
    borderWidth: 1, borderColor: theme.border, backgroundColor: theme.white,
  },
  windowArrow: { fontSize: 16, color: theme.ink },
  windowLabel: { fontSize: 14, fontWeight: '700', color: theme.ink, paddingHorizontal: 4 },
  selectionBar: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: theme.primaryContainer, borderRadius: theme.radiusSm,
  },
  selectionText: { fontSize: 14, fontWeight: '700', color: theme.onPrimaryContainer, marginRight: 4 },
  rowFlex: { flexDirection: 'row' },
  headerCell: {
    height: LINE_H, justifyContent: 'center', paddingHorizontal: 6, backgroundColor: theme.background,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider,
  },
  pastHeader: { opacity: 0.6 },
  addColumn: { width: 44, alignItems: 'center' },
  headerText: { fontSize: 12, fontWeight: '700', color: theme.muted, textAlign: 'center' },
  line: { height: LINE_H, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider },
  section: { backgroundColor: theme.background, paddingHorizontal: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sectionText: { fontSize: 14, fontWeight: '700', color: theme.ink },
  sectionHeader: { fontSize: 12, color: theme.muted, marginLeft: 6, flexShrink: 1 },
  child: { backgroundColor: theme.background },
  label: { paddingRight: 8, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: theme.divider },
  labelText: { fontSize: 14, color: theme.ink, flexShrink: 1 },
  attribute: { width: ATTR_W, paddingHorizontal: 6, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: theme.divider },
  attributeText: { fontSize: 12, color: theme.muted },
  cell: { width: CELL_W, paddingHorizontal: 4 },
  cellContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  cellText: { fontSize: 14, color: theme.ink, textAlign: 'right', flexShrink: 1 },
  glyph: { fontSize: 12 },
  greyed: { backgroundColor: theme.background },
  bold: { fontWeight: '700' },
  link: { color: theme.info, textDecorationLine: 'underline' },
  changed: { fontStyle: 'italic' },
  changedDot: { position: 'absolute', top: -8, right: -2, width: 5, height: 5, borderRadius: 3, backgroundColor: theme.primary },
  selected: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.primary, opacity: 0.18, borderWidth: 1, borderColor: theme.primary,
  },
  input: {
    height: LINE_H - 8, borderWidth: 1, borderColor: theme.info, borderRadius: theme.radiusSm, paddingHorizontal: 4,
    fontSize: 14, textAlign: 'right', color: theme.ink,
  },
  inputInvalid: { borderColor: theme.danger, borderWidth: 2 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8 },
  infoText: { fontSize: 12, color: theme.muted, flexShrink: 1 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 16, height: 16, borderRadius: 3 },
  legendText: { fontSize: 12, color: theme.ink },
}));
