import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ActionList, ActionMenu, Button, ButtonGroup, Text, TextInput } from '@kit'
import { confirmationOf } from '@rn/core/actionConfirmation'
import { ChevronDownIcon, ChevronRightIcon } from '@kit/icons'
import {
  addColumnLabelOf, attributeValue, cellA11yLabel, cellEditor, cellParameters, cellTone, editableShape, editsOf, editsStateKey,
  effectiveTone, glyphOf, groupHeaders, initialCollapsed, isActionableLink, isBatch, isCellEditable, isEdited, isGreyed,
  isNumericEditor, legendItems, markTone, matrixLines, rowLines, selectionActionParameters, selectionBarItems, selectionConfirmationMessage,
  selectionShapeOf, selectionStateKey, selects, shouldCommit,
  shownValue, toggleSection, type MatrixColumnMeta, type MatrixGridMeta, type MatrixRowMeta, type MatrixSelectionActionMeta,
} from '@rn/renderer/matrixGrid'
import {
  acceptValue, cellKey, emptySelection, normalisedMode, pasteEdits, selectClick, selectDrag, selectedCount, selectExtend,
  selectionEntries, selectionFromEntries, selectToggle, withEdit, type CellRef, type MatrixEdits, type MatrixSelection,
} from '@rn/renderer/matrixModel'
import { useController } from '@mr/render/ViewHost'
import { BOX_STYLE, styleOf } from '@mr/render/styleOf'
import { tx } from '@mr/i18n/texts'
import type { CatalogueProps } from '../types'
import { toneBg, toneBorder, toneFg, type Dict } from './common'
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
 *    the add-column header button.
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

  const [collapsed, setCollapsed] = useState(() => initialCollapsed(m))
  const [filter, setFilter] = useState('')
  const [selection, setSelection] = useState<MatrixSelection>(() => selectionFromEntries(hostState()[selectionStateKey(gridId)]))
  const [edits, setEdits] = useState<MatrixEdits>(() => editsOf(hostState(), gridId))
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const [focus, setFocus] = useState<Focus>({ r: 0, c: 0 })
  const [editing, setEditing] = useState<Editing | null>(null)
  const wantFocus = useRef(false)
  const cells = useRef(new Map<string, HTMLTableCellElement>())
  const drag = useRef<{ from: CellRef; base: MatrixSelection } | null>(null)

  // a new grid from the server is the truth again: selection and edits read back from the host state
  useEffect(() => {
    setCollapsed(initialCollapsed(m))
    setSelection(selectionFromEntries(hostState()[selectionStateKey(gridId)]))
    setEdits(editsOf(hostState(), gridId))
    setOverrides({})
    setEditing(null)
  }, [metadata]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const end = () => { drag.current = null }
    window.addEventListener('mouseup', end)
    return () => window.removeEventListener('mouseup', end)
  }, [])

  const groups = groupHeaders(columns)
  const hasGroups = groups.some((g) => g.label)
  const lines = useMemo(() => matrixLines(m, collapsed, m.rowFilter ? filter : ''), [m, collapsed, filter])
  const rowsOnScreen = rowLines(lines)
  const shape = useMemo(() => selectionShapeOf(m, lines), [m, lines])
  const entries = selectionEntries(shape, selection)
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
    const nextEntries = selectionEntries(shape, next)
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
      if (gridId) controller.putState(editsStateKey(gridId), next)
    } else {
      const previous = overrides[localKey(row, column)] ?? cell?.value ?? ''
      if (shouldCommit(m, previous, accepted.value)) {
        setOverrides((o) => ({ ...o, [localKey(row, column)]: accepted.value }))
        void controller.runAction(String(m.editActionId), { ...cellParameters(row, column, accepted.value) })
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
    const anchor = entries.length ? { rowId: entries[0].rowId, columnId: entries[0].columnIds[0] } : refAt(focus.r, focus.c)
    const { rows, columns: cols } = editableShape(m, lines)
    const next = pasteEdits(rows, cols, anchor, text, edits, (r, c) => rowsOnScreen[r]?.row.cells?.[c]?.value ?? '')
    if (next === edits) return
    setEdits(next)
    if (gridId) controller.putState(editsStateKey(gridId), next)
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
        if (row && isActionableLink(m, row.cells?.[c])) { e.preventDefault(); void controller.runAction(String(m.cellActionId), { ...cellParameters(row, columns[c], valueAt(r, c)) }) }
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

  return (
    <div className="mv-matrix-wrap" style={styleOf(component, BOX_STYLE)}>
      {m.rowFilter && (
        <div className="mv-matrix-filter">
          <TextInput aria-label={tx('matrixFilterRows')} placeholder={tx('matrixFilterRows')} value={filter}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFilter(e.target.value)} />
        </div>
      )}
      <div className="mv-matrix mv-box" onPaste={paste}>
        <table role="grid" aria-label={m.rowHeaderLabel || undefined} aria-multiselectable={selecting ? true : undefined}>
          <thead>
            {hasGroups && (
              <tr>
                <th className="mv-rowhead" colSpan={frozen} />
                {groups.map((g, i) => <th key={i} colSpan={g.span} style={{ textAlign: 'center' }}>{g.label}</th>)}
                {m.addColumnActionId ? <th /> : null}
              </tr>
            )}
            <tr>
              <th className="mv-rowhead" scope="col">{m.rowHeaderLabel ?? ''}</th>
              {attributeColumns.map((c, i) => <th key={c.id ?? i} scope="col" className="mv-matrix-attr" style={{ left: attrLeft(i) }}>{c.label}</th>)}
              {columns.map((c, i) => {
                const t = cellTone(undefined, c)
                return <th key={c.id ?? i} scope="col" className={c.past ? 'mv-matrix-past' : undefined}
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
                  <th scope="row" className="mv-rowhead" style={{ fontWeight: row.emphasis ? 600 : 400, paddingLeft: `calc(var(--base-size-8) + ${depth} * var(--base-size-16))` }}>
                    {line.toggleKey ? (
                      <button type="button" className="mv-matrix-toggle" aria-expanded={!!line.expanded} aria-label={row.label ?? ''}
                        onClick={() => setCollapsed((s) => toggleSection(s, line.toggleKey!))}>
                        <span aria-hidden>{line.expanded ? '▾' : '▸'}</span> {row.label}
                      </button>
                    ) : row.label}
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
                        <td key={c} role="gridcell" className={cls} style={style}>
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
                      <td key={c} role="gridcell" className={cls} style={style} aria-label={name} title={cell?.tooltip ?? undefined}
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
                                onClick={(e) => { if (e.shiftKey || e.ctrlKey || e.metaKey) return; void controller.runAction(String(m.cellActionId), { ...cellParameters(row, column, value) }) }}>{value}</button>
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
