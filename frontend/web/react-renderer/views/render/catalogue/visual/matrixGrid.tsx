import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ActionList, ActionMenu, Button, ButtonGroup, Text, TextInput } from '@kit'
import { confirmationOf } from '@rn/core/actionConfirmation'
import { ChevronDownIcon, ChevronRightIcon } from '@kit/icons'
import {
  addColumnLabelOf, attributeValue, cellA11yLabel, cellEditor, cellParameters, cellTone, editableShape, editsOf, editsStateKey,
  effectiveTone, glyphOf, groupHeaders, initialCollapsed, isActionableLink, isBatch, isCellEditable, isEdited, isGreyed,
  isNumericEditor, layerToggles, legendItems, markTone, matrixLines, rowHeading, rowLines, selectionShapeOf, selectionStateKey,
  selects, shouldCommit, shownValue, toggleSection, selectionActionParameters, selectionBarItems, selectionConfirmationMessage,
  type MatrixColumnMeta, type MatrixGridMeta, type MatrixRowMeta, type MatrixSelectionActionMeta,
} from '@rn/renderer/matrixGrid'
import {
  acceptValue, cellKey, emptySelection, normalisedMode, pasteEdits, selectClick, selectDrag, selectedCount, selectExtend,
  selectionEntries, selectionFromEntries, selectToggle, withEdit, type CellRef, type MatrixEdits, type MatrixSelection,
} from '@rn/renderer/matrixModel'
import {
  browserStorage, cellActionParameters, drawnEdits, hasWindow, layeredGrid, layerEditWrites, layersOf, readLayerChoice,
  selectionOfRows, selectionOnDrawnRows, toggleLayer, visibleLayers, windowParameters, writeLayerChoice, type LayerRef,
  type WindowDirection,
} from '@rn/renderer/matrixLayers'
import { useController } from '@mr/render/ViewHost'
import { BOX_STYLE, styleOf } from '@mr/render/styleOf'
import { tx } from '@mr/i18n/texts'
import type { CatalogueProps } from '../types'
import { toneBg, toneBorder, toneFg, type Dict } from './common'
import { useMoreColumns } from '@mr/views/render/listing/moreColumns'
import { useWholeColumns } from './matrixColumns'
import { afterCommit, gridKeyIntent, movedFocus } from './matrixKeys'

interface Focus { r: number; c: number }
interface Editing { r: number; c: number; text: string; invalid: boolean }

/**
 * MatrixGrid (metrics × dates, a month × day strip, a matrix editor, a spreadsheet): grouped column
 * headers, collapsible sections (with their header text) and sub-rows, tones per cell or column.
 * The wave 2 drawing contract (design/backoffice-components.md "Wave 2 — as built"):
 *  - a `grid` of `gridcell`s named "<row>, <column>: <value>[, <tooltip>][, changed]", aria-selected
 *    while selection is on, aria-disabled for a cell that does not exist; fill = tone (a live tone
 *    rule wins), mark = an inset 2px ring OVER the fill, icon before the value, past/disabled greyed;
 *  - selection (cell | range | rowRange): click, Shift+click / drag, Ctrl/⌘+click, the keyboard
 *    (arrows, Shift+arrows, Space, Ctrl+Space, Escape); a toolbar "Selection" with "N selected", the
 *    selection actions (run with `_selection`) and "Clear selection"; `<gridId>_selection` is a SEED
 *    of the host state (never dirty), `selectionActionId` runs on every change;
 *  - editing: Enter / F2 / double-click / typing opens the editor (a spinbutton for integer/number),
 *    Enter commits and moves down, Tab right, Escape cancels, a refused value stays open with
 *    aria-invalid; immediate mode runs editActionId, batch mode writes `<gridId>_edits` (an ordinary
 *    edit: dirty when the page tracks it) and Ctrl/⌘+V pastes TSV from the selection's top-left;
 *  - row filter "Filter rows", attribute columns (frozen after the row header), legend "Legend",
 *    the add-column header button;
 *  - layers (3.4): a "Layers" group of toggle buttons (aria-pressed; the last one shown stays on),
 *    remembered per grid in localStorage `mateu-matrix-layers` (the web lib's entry); the grid drawn
 *    is `layeredGrid`'s, each layer's batch edits under `<gridId>_edits_<layerId>`, `_layer` with an
 *    edit or a cell action; « / » run `windowActionId` with `_direction` and `_windowStart`.
 * Selection, editing, paste, tone rules and the filter are the React Native core's rules
 * (`@rn/renderer/matrixModel`), held to the client corpora with libs/mateu, Redwood and IntelliJ.
 */
export function MatrixGrid({ component, metadata, state }: CatalogueProps) {
  const controller = useController()
  const m = metadata as unknown as MatrixGridMeta
  const gridId = String(component['id'] ?? metadata['id'] ?? '')
  const columns = m.columns ?? []
  const attributeColumns = m.attributeColumns ?? []
  const batch = isBatch(m)
  const mode = normalisedMode(m.selection)
  const selecting = selects(m)
  const hostState = (): Dict => ({ ...(state ?? {}), ...controller.currentComponentState })

  // layers: the user's choice (remembered per grid), the grid as drawn for it
  const layers = layersOf(m)
  const [visible, setVisible] = useState<string[]>(() => visibleLayers(layers, readLayerChoice(browserStorage(), gridId)))
  const view = useMemo(() => layeredGrid(m, visible), [metadata, visible]) // eslint-disable-line react-hooks/exhaustive-deps
  const drawn = view.grid
  const refs: Record<string, LayerRef> = view.refs
  const layered = Object.keys(refs).length > 0
  const readEdits = (r: Record<string, LayerRef> = refs): MatrixEdits =>
    Object.keys(r).length ? drawnEdits(r, (k) => hostState()[k], gridId) : editsOf(hostState(), gridId)
  const readSelection = (r: Record<string, LayerRef> = refs): MatrixSelection => {
    const stored = hostState()[selectionStateKey(gridId)]
    return selectionFromEntries(Object.keys(r).length ? selectionOnDrawnRows(r, stored) : stored)
  }
  const writeEdits = (next: MatrixEdits) => {
    if (!gridId) return
    // each layer's edits travel under a key of their own: <gridId>_edits_<layerId>
    if (layered) for (const w of layerEditWrites(refs, (k) => hostState()[k], gridId, next)) controller.putState(w.key, w.value)
    else controller.putState(editsStateKey(gridId), next)
  }
  const paramsOf = (row: MatrixRowMeta, column: MatrixColumnMeta, value: string) =>
    layered ? cellActionParameters(refs, row.id ?? '', column.id ?? '', value) : { ...cellParameters(row, column, value) }

  const [collapsed, setCollapsed] = useState(() => initialCollapsed(drawn))
  const [filter, setFilter] = useState('')
  const [selection, setSelection] = useState<MatrixSelection>(() => readSelection())
  const [edits, setEdits] = useState<MatrixEdits>(() => readEdits())
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const [focus, setFocus] = useState<Focus>({ r: 0, c: 0 })
  const [editing, setEditing] = useState<Editing | null>(null)
  const wantFocus = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const cells = useRef(new Map<string, HTMLTableCellElement>())
  const drag = useRef<{ from: CellRef; base: MatrixSelection } | null>(null)

  // a new grid from the server is the truth again: selection and edits read back from the host state
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return }
    // a new grid (a paged window) keeps the user's layers, only those it still declares
    const nextVisible = visibleLayers(layersOf(m), visible)
    const next = layeredGrid(m, nextVisible)
    if (nextVisible.join('\u0000') !== visible.join('\u0000')) setVisible(nextVisible)
    setCollapsed(initialCollapsed(next.grid))
    setSelection(readSelection(next.refs))
    setEdits(readEdits(next.refs))
    setOverrides({})
    setEditing(null)
  }, [metadata]) // eslint-disable-line react-hooks/exhaustive-deps

  const showLayers = (next: string[]) => {
    if (next === visible) return
    const nextRefs = layeredGrid(m, next).refs
    setVisible(next)
    setEditing(null)
    setEdits(readEdits(nextRefs))
    setSelection(readSelection(nextRefs))
    writeLayerChoice(browserStorage(), gridId, next)
  }
  const page = (direction: WindowDirection) => {
    if ((m.windowActionId ?? '').trim()) void controller.runAction(String(m.windowActionId), windowParameters(m, direction))
  }

  useEffect(() => {
    const end = () => { drag.current = null }
    window.addEventListener('mouseup', end)
    return () => window.removeEventListener('mouseup', end)
  }, [])

  const groups = groupHeaders(columns)
  const hasGroups = groups.some((g) => g.label)
  const lines = useMemo(() => matrixLines(drawn, collapsed, m.rowFilter ? filter : ''), [drawn, collapsed, filter, m.rowFilter])
  const rowsOnScreen = rowLines(lines)
  const shape = useMemo(() => selectionShapeOf(m, lines), [m, lines])
  /** The selection as it travels: real row ids (a layered grid's sub-rows merge into their row). */
  const travelling = (drawnEntries: ReturnType<typeof selectionEntries>) => layered ? selectionOfRows(refs, drawnEntries) : drawnEntries
  const drawnEntries = selectionEntries(shape, selection)
  const entries = travelling(drawnEntries)
  const count = selectedCount(entries)
  /** A selection action: its parameters with the selection, after its question if it asks one. */
  const runSelectionAction = async (a: MatrixSelectionActionMeta) => {
    if (a.confirmation) {
      const texts = confirmationOf(
        { id: a.actionId, confirmationRequired: true, confirmationTexts: { ...a.confirmation, message: selectionConfirmationMessage(a.confirmation.message, count) } },
        { label: a.label ?? undefined, count })
      if (texts && !(await controller.session.confirmAction(texts))) return
    }
    await controller.runAction(String(a.actionId), selectionActionParameters(a, entries))
  }

  useEffect(() => {
    if (!wantFocus.current || editing) return
    wantFocus.current = false
    cells.current.get(`${focus.r}:${focus.c}`)?.focus()
  })

  // ── selection ───────────────────────────────────────────────────────────────────────────────
  const applySelection = (next: MatrixSelection) => {
    setSelection(next)
    const nextEntries = travelling(selectionEntries(shape, next))
    // a SEED: sent with every action of the host, never makes the page dirty
    if (gridId) controller.currentComponentState[selectionStateKey(gridId)] = nextEntries
    if ((m.selectionActionId ?? '').trim()) void controller.runAction(String(m.selectionActionId), { _selection: nextEntries }, true)
  }
  const refAt = (r: number, c: number): CellRef => ({ rowId: rowsOnScreen[r]?.row.id ?? '', columnId: columns[c]?.id ?? '' })

  // ── editing ─────────────────────────────────────────────────────────────────────────────────
  const localKey = (row: MatrixRowMeta, column: MatrixColumnMeta) => `${row.id ?? ''}::${column.id ?? ''}`
  const valueAt = (r: number, c: number): string => {
    const row = rowsOnScreen[r]?.row
    const column = columns[c]
    if (!row || !column) return ''
    const cell = row.cells?.[c]
    return batch ? shownValue(edits, row, column, cell) : (overrides[localKey(row, column)] ?? cell?.value ?? '')
  }
  const editable = (r: number, c: number) => !!rowsOnScreen[r] && isCellEditable(m, rowsOnScreen[r].row, c)
  const startEdit = (r: number, c: number, text?: string) => {
    if (!editable(r, c)) return false
    setFocus({ r, c })
    setEditing({ r, c, text: text ?? valueAt(r, c), invalid: false })
    return true
  }
  const commit = (how: 'enter' | 'tab' | 'shiftTab' | 'blur') => {
    if (!editing) return
    const { r, c, text } = editing
    const row = rowsOnScreen[r]?.row
    const column = columns[c]
    if (!row || !column) { setEditing(null); return }
    const cell = row.cells?.[c]
    const accepted = acceptValue(cellEditor(row, column), text)
    if (!accepted.ok) { setEditing({ ...editing, invalid: true }); return }
    if (batch) {
      const next = withEdit(edits, row.id ?? '', column.id ?? '', accepted.value, cell?.value ?? '')
      setEdits(next)
      writeEdits(next)
    } else {
      const previous = overrides[localKey(row, column)] ?? cell?.value ?? ''
      if (shouldCommit(m, previous, accepted.value)) {
        setOverrides((o) => ({ ...o, [localKey(row, column)]: accepted.value }))
        void controller.runAction(String(m.editActionId), paramsOf(row, column, accepted.value))
      }
    }
    setEditing(null)
    if (how !== 'blur') { setFocus(afterCommit({ r, c }, how, rowsOnScreen.length, columns.length)); wantFocus.current = true }
  }
  const cancel = () => { setEditing(null); wantFocus.current = true }

  const paste = (e: React.ClipboardEvent) => {
    if (!batch || editing) return
    const text = e.clipboardData.getData('text/plain')
    if (!text) return
    e.preventDefault()
    const anchor = drawnEntries.length ? { rowId: drawnEntries[0].rowId, columnId: drawnEntries[0].columnIds[0] } : refAt(focus.r, focus.c)
    const { rows, columns: cols } = editableShape(m, lines)
    const next = pasteEdits(rows, cols, anchor, text, edits, (r, c) => rowsOnScreen[r]?.row.cells?.[c]?.value ?? '')
    if (next === edits) return
    setEdits(next)
    writeEdits(next)
  }

  const onCellKeyDown = (e: React.KeyboardEvent, r: number, c: number) => {
    if (editing) return
    const intent = gridKeyIntent(e)
    const here = refAt(r, c)
    switch (intent.kind) {
      case 'move': {
        e.preventDefault()
        const next = movedFocus({ r, c }, intent.dr, intent.dc, rowsOnScreen.length, columns.length)
        setFocus(next); wantFocus.current = true
        if (intent.extend && selecting) {
          const base = selection.anchor ? selection : selectClick(shape, mode, selection, here)
          applySelection(selectExtend(shape, mode, base, refAt(next.r, next.c)))
        }
        return
      }
      case 'select': if (selecting) { e.preventDefault(); applySelection(selectClick(shape, mode, selection, here)) } return
      case 'toggle': if (selecting) { e.preventDefault(); applySelection(selectToggle(shape, mode, selection, here)) } return
      case 'clear': if (selecting && selection.cells.size) { e.preventDefault(); applySelection(emptySelection()) } return
      case 'edit': {
        if (startEdit(r, c)) { e.preventDefault(); return }
        const row = rowsOnScreen[r]?.row
        if (row && isActionableLink(m, row.cells?.[c])) { e.preventDefault(); void controller.runAction(String(m.cellActionId), paramsOf(row, columns[c], valueAt(r, c))) }
        return
      }
      case 'type': if (startEdit(r, c, intent.char)) e.preventDefault(); return
      default: return
    }
  }

  const onCellMouseDown = (e: React.MouseEvent, r: number, c: number) => {
    if (e.button !== 0 || !selecting || editing) return
    const here = refAt(r, c)
    setFocus({ r, c })
    if (e.shiftKey) { e.preventDefault(); applySelection(selectExtend(shape, mode, selection, here)); return }
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); applySelection(selectToggle(shape, mode, selection, here)); return }
    drag.current = { from: here, base: selection }
    applySelection(selectClick(shape, mode, selection, here))
  }
  const onCellMouseEnter = (e: React.MouseEvent, r: number, c: number) => {
    if (!drag.current || !(e.buttons & 1) || mode === 'cell') return
    applySelection(selectDrag(shape, mode, drag.current.base, drag.current.from, refAt(r, c)))
  }

  const legend = legendItems(m)
  const frozen = 1 + attributeColumns.length
  const attrLeft = (i: number) => `calc(var(--mv-matrix-rowhead-w) + ${i} * var(--mv-matrix-attr-w))`

  // whole columns end at the edge as if they were all: the frame says there are more
  const frame = useRef<HTMLDivElement>(null)
  useMoreColumns(frame)
  useWholeColumns(box, columns.map((c) => c.label).join('|') + visible.join('|') + attributeColumns.length)

  const toggles = layerToggles(layers, visible)
  const paging = hasWindow(m)
  /** A row's heading: a layer sub-row names its row on the first sub-row and its layer on each. */
  const heading = (row: MatrixRowMeta) => {
    const h = rowHeading(row)
    return h.layer
      ? <>{h.name ? <>{h.name} </> : null}<span className="mv-matrix-layer-label">{h.layer}</span></>
      : h.name
  }

  return (
    <div className="mv-matrix-wrap" style={styleOf(component, BOX_STYLE)}>
      {(toggles.length > 1 || paging) && (
        <div className="mv-matrix-toolbar">
          {toggles.length > 1 && (
            <div role="group" aria-label={tx('matrixLayers')} className="mv-matrix-layers">
              <span className="mv-matrix-toolbar-label" aria-hidden>{tx('matrixLayers')}</span>
              {toggles.map((t) => (
                <button key={t.id} type="button" className={t.on ? 'mv-matrix-layer mv-matrix-layer-on' : 'mv-matrix-layer'}
                  aria-pressed={t.on} aria-disabled={t.locked || undefined} data-layer={t.id}
                  onClick={() => showLayers(toggleLayer(layers, visible, t.id))}>
                  {t.on && <span aria-hidden className="mv-matrix-layer-check">✓</span>}{t.label}
                </button>
              ))}
            </div>
          )}
          {paging && (
            <div role="group" aria-label={m.windowLabel || undefined} className="mv-matrix-window">
              <button type="button" className="mv-matrix-window-button" aria-label={tx('matrixPreviousWindow')} title={tx('matrixPreviousWindow')}
                onClick={() => page('previous')}>«</button>
              {m.windowLabel ? <span className="mv-matrix-window-label" aria-live="polite">{m.windowLabel}</span> : null}
              <button type="button" className="mv-matrix-window-button" aria-label={tx('matrixNextWindow')} title={tx('matrixNextWindow')}
                onClick={() => page('next')}>»</button>
            </div>
          )}
        </div>
      )}
      {m.rowFilter && (
        <div className="mv-matrix-filter">
          <TextInput aria-label={tx('matrixFilterRows')} placeholder={tx('matrixFilterRows')} value={filter}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFilter(e.target.value)} />
        </div>
      )}
      <div ref={frame} className="mateu-table-frame mv-matrix-frame">
      <div ref={box} className="mv-matrix mv-box" onPaste={paste}>
        <table role="grid" aria-label={m.rowHeaderLabel || undefined} aria-multiselectable={selecting ? true : undefined}>
          <thead>
            {hasGroups && (
              <tr>
                <th className="mv-rowhead" colSpan={frozen} />
                {groups.map((g, i) => <th key={i} colSpan={g.span} className="mv-matrix-group"><span>{g.label}</span></th>)}
                {m.addColumnActionId ? <th /> : null}
              </tr>
            )}
            <tr>
              <th className="mv-rowhead" scope="col">{m.rowHeaderLabel ?? ''}</th>
              {attributeColumns.map((c, i) => <th key={c.id ?? i} scope="col" className="mv-matrix-attr" style={{ left: attrLeft(i) }}>{c.label}</th>)}
              {columns.map((c, i) => {
                const t = cellTone(undefined, c)
                return <th key={c.id ?? i} scope="col" data-c={i} className={c.past ? 'mv-matrix-col mv-matrix-past' : 'mv-matrix-col'}
                  style={{ textAlign: 'right', background: t ? toneBg(t) : undefined, color: t ? toneFg(t) : undefined }}>{c.label}</th>
              })}
              {m.addColumnActionId ? (
                <th className="mv-matrix-add">
                  <Button size="small" variant="invisible" aria-label={addColumnLabelOf(m)} title={addColumnLabelOf(m)}
                    onClick={() => void controller.runAction(String(m.addColumnActionId))}>+</Button>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              if (line.kind === 'section') {
                return (
                  <tr key={line.key} className="mv-section">
                    <td colSpan={columns.length + frozen + (m.addColumnActionId ? 1 : 0)}>
                      <Button variant="invisible" size="small" leadingVisual={line.collapsed ? ChevronRightIcon : ChevronDownIcon} aria-expanded={!line.collapsed}
                        onClick={() => setCollapsed((s) => toggleSection(s, line.key))}>{line.title}</Button>
                      {line.header && <span className="mv-matrix-section-header">{line.header}</span>}
                    </td>
                  </tr>
                )
              }
              const r = rowsOnScreen.indexOf(line)
              const row = line.row
              const depth = line.depth ?? 0
              return (
                <tr key={line.key} className={depth ? 'mv-matrix-child' : undefined}>
                  <th scope="row" className="mv-rowhead" aria-label={row.layerLabel ? row.label ?? undefined : undefined} style={{ fontWeight: row.emphasis ? 600 : 400, paddingLeft: `calc(var(--base-size-8) + ${depth} * var(--base-size-16))` }}>
                    {line.toggleKey ? (
                      <button type="button" className="mv-matrix-toggle" aria-expanded={!!line.expanded} aria-label={row.label ?? ''}
                        onClick={() => setCollapsed((s) => toggleSection(s, line.toggleKey!))}>
                        <span aria-hidden>{line.expanded ? '▾' : '▸'}</span> {heading(row)}
                      </button>
                    ) : heading(row)}
                  </th>
                  {attributeColumns.map((c, i) => <td key={c.id ?? i} className="mv-matrix-attr" style={{ left: attrLeft(i) }}>{attributeValue(row, c)}</td>)}
                  {columns.map((column, c) => {
                    const cell = row.cells?.[c]
                    const isEditing = editing?.r === r && editing.c === c
                    const value = isEditing ? editing!.text : valueAt(r, c)
                    const changed = batch && isEdited(edits, row, column)
                    const tone = effectiveTone(m, row, column, cell, value)
                    const mark = markTone(cell)
                    const greyed = isGreyed(cell, column)
                    const selected = selection.cells.has(cellKey(row.id ?? '', column.id ?? ''))
                    const name = cellA11yLabel(row, column, cell?.disabled ? '' : value, { tooltip: cell?.tooltip, changed })
                    const cls = ['mv-matrix-cell', greyed && 'mv-matrix-greyed', selected && 'mv-matrix-selected', changed && 'mv-matrix-changed'].filter(Boolean).join(' ')
                    const style: React.CSSProperties = {
                      backgroundColor: tone && !cell?.disabled ? toneBg(tone) : undefined,
                      color: tone && !greyed ? toneFg(tone) : undefined,
                      fontWeight: row.emphasis ? 600 : undefined,
                      boxShadow: mark ? `inset 0 0 0 2px ${toneBorder(mark)}` : undefined,
                    }
                    if (isEditing) {
                      const editor = cellEditor(row, column)
                      const numeric = isNumericEditor(editor)
                      return (
                        <td key={c} role="gridcell" data-c={c} className={cls} style={style}>
                          <input autoFocus role={numeric ? 'spinbutton' : undefined} inputMode={numeric ? (editor?.type === 'integer' ? 'numeric' : 'decimal') : undefined}
                            aria-label={`${row.label ?? ''}, ${column.label ?? ''}`} aria-invalid={editing!.invalid || undefined}
                            aria-valuemin={numeric && editor?.min != null ? editor.min : undefined} aria-valuemax={numeric && editor?.max != null ? editor.max : undefined}
                            aria-valuenow={numeric && value.trim() !== '' && !Number.isNaN(Number(value)) ? Number(value) : undefined}
                            title={editing!.invalid ? tx('matrixRefused') : undefined}
                            value={editing!.text}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setEditing({ r, c, text: e.currentTarget.value, invalid: false })}
                            onBlur={() => commit('blur')}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') { e.preventDefault(); commit('enter') }
                              else if (e.key === 'Tab') { e.preventDefault(); commit(e.shiftKey ? 'shiftTab' : 'tab') }
                              else if (e.key === 'Escape') { e.preventDefault(); cancel() }
                            }} />
                        </td>
                      )
                    }
                    const link = isActionableLink(m, cell)
                    const focusable = focus.r === r && focus.c === c
                    return (
                      <td key={c} role="gridcell" data-c={c} className={cls} style={style} aria-label={name} title={cell?.tooltip ?? undefined}
                        aria-selected={selecting ? selected : undefined} aria-disabled={cell?.disabled ? true : undefined}
                        aria-readonly={!editable(r, c) || undefined}
                        tabIndex={focusable ? 0 : -1}
                        ref={(el) => { if (el) cells.current.set(`${r}:${c}`, el); else cells.current.delete(`${r}:${c}`) }}
                        onFocus={() => { if (!focusable) setFocus({ r, c }) }}
                        onKeyDown={(e) => onCellKeyDown(e, r, c)}
                        onMouseDown={(e) => onCellMouseDown(e, r, c)}
                        onMouseEnter={(e) => onCellMouseEnter(e, r, c)}
                        onDoubleClick={() => startEdit(r, c)}>
                        {cell?.disabled ? null : (
                          <>
                            {cell?.icon ? <span className="mv-matrix-icon" aria-hidden>{glyphOf(cell.icon)}</span> : null}
                            {link ? (
                              <button type="button" tabIndex={-1} className="mv-link mv-matrix-link"
                                onClick={(e) => { if (e.shiftKey || e.ctrlKey || e.metaKey) return; void controller.runAction(String(m.cellActionId), paramsOf(row, column, value)) }}>{value}</button>
                            ) : value}
                          </>
                        )}
                      </td>
                    )
                  })}
                  {m.addColumnActionId ? <td /> : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      </div>
      {count > 0 && (
        <div role="toolbar" aria-label={tx('matrixSelection')} className="mv-matrix-selection">
          <Text weight="semibold" size="small" aria-live="polite">{tx('matrixSelected', { n: count })}</Text>
          <ButtonGroup>
            {selectionBarItems(m.selectionActions).map((item, i) => item.kind === 'action' ? (
              <Button key={`a${i}`} size="small" onClick={() => void runSelectionAction(item.action)}>
                {item.action.label || item.action.actionId}
              </Button>
            ) : (
              <ActionMenu key={`g${i}`}>
                <ActionMenu.Button size="small">{item.label}</ActionMenu.Button>
                <ActionMenu.Overlay>
                  <ActionList>
                    {item.actions.map((a, j) => (
                      <ActionList.Item key={j} onSelect={() => void runSelectionAction(a)}>{a.label || a.actionId}</ActionList.Item>
                    ))}
                  </ActionList>
                </ActionMenu.Overlay>
              </ActionMenu>
            ))}
          </ButtonGroup>
          <Button size="small" variant="invisible" onClick={() => applySelection(emptySelection())}>{tx('matrixClearSelection')}</Button>
        </div>
      )}
      {legend.length > 0 && (
        <ul className="mv-matrix-legend" aria-label={tx('matrixLegend')}>
          {legend.map((item, i) => (
            <li key={i}>
              <span aria-hidden className={item.kind === 'mark' ? 'mv-matrix-swatch mv-matrix-ring' : 'mv-matrix-swatch'}
                style={item.kind === 'mark'
                  ? { boxShadow: `inset 0 0 0 2px ${item.tone ? toneBorder(item.tone) : 'var(--borderColor-default)'}` }
                  : { background: item.tone ? toneBg(item.tone) : 'var(--bgColor-muted)' }} />
              {item.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
