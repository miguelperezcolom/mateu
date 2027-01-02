import React, { useEffect, useRef, useState } from 'react'
import { modifiersMatch } from '@rn/core/keyShortcuts'
import { Button, Checkbox, IconButton, Label, Select, Text, TextInput, VisuallyHidden } from '@kit'
import { cellText as listingCellText } from '@rn/renderer/cellText'
import { isFreeMap, mapCellText } from '@rn/core/mapCellText'
import { cellTone } from '@rn/renderer/crudListing'
import { cellIcon, firstRuleTone, type IconEntry, type ToneRule } from '@rn/core/toneRules'
import { buildAggregateFooters, totalsOfRows } from '@rn/core/listingGroups'
import { WireIcon } from '../catalogue/display/shared'
import { TONE_FG } from '../listing/tones'
import { labelVariantOf } from '../looks'
import { PlusIcon, TrashIcon } from '@kit/icons'
import { flattenColumnGroups } from '@rn/renderer/columnGroups'
import { tx } from '@mr/i18n/texts'
import { columnAlign } from '@infra/ui/columnAlign'
import { fixedColumnWidth, readOnlyColumnMinWidth } from './gridColumnWidth'
import { selectAllState, toggledAll, toggledRow } from '@rn/core/bulkBar'
import { editorWidthRem, newBlankRow, rowKey, rowsStacked } from '@rn/core/gridRows'
import { enterFrom, withoutRow } from './inRowKeys'

/** "+" was pressed on a grid edited in its rows: the row that takes the focus once drawn — kept out
    of the component, which the server's answer (the row it adds) draws anew. */
let pendingRowFocus: { grid: string; row: number } | null = null
/** Each grid's last width: drawn anew (an answer from the server), it starts as it was, not as a table. */
const lastWidths = new Map<string, number>()

/** The control of a cell (a design system's own input element too), for the focus. */
const CONTROL = 'input,select,textarea,button,[tabindex]:not([tabindex="-1"]),ui5-input,ui5-select,ui5-checkbox,ui5-date-picker,ui5-step-input'

type Dict = Record<string, unknown>

export type GridColumn = Column

interface Column {
  id: string
  label: string
  dataType?: string
  stereotype?: string
  editable?: boolean
  editorType?: string
  editorOptions?: { value: unknown; label: string }[] | null
  /** a button column (`stereotype: button` or an actionId): its fixed text, else the cell's value */
  actionId?: string
  text?: string
  /** a status column's tone per raw value (`@Status` mappings), and an enum's labels */
  tones?: Record<string, string> | null
  valueLabels?: Record<string, string> | null
  /** an icon per value (`@IconFor`), a tone by rule (`@ToneWhen`), a total under the column (`@Aggregate`) */
  icons?: Record<string, IconEntry> | null
  toneWhen?: ToneRule[] | null
  aggregate?: string
  /** numbers, money and dates line up at the end, as the wire says */
  align?: string
  width?: string
  flexGrow?: string
}

const NUMERIC = new Set(['integer', 'int', 'long', 'number', 'double', 'float', 'decimal', 'money'])

/** The grid's columns off the wire (GridColumn nodes, groups flattened); none → the first row's keys. */
export function gridColumnsOf(columns: unknown, rows: Dict[]): Column[] {
  const flat = flattenColumnGroups((columns as Dict[] | undefined) ?? [])
    .map((c) => ((c as Dict)['metadata'] as Dict | undefined) ?? (c as Dict))
    .filter((m) => m && typeof m['id'] === 'string')
    .map((m) => ({
      id: String(m['id']), label: String(m['label'] ?? m['id']),
      dataType: m['dataType'] as string | undefined, stereotype: m['stereotype'] as string | undefined,
      editable: m['editable'] === true, editorType: m['editorType'] as string | undefined,
      editorOptions: (m['editorOptions'] as Column['editorOptions']) ?? null,
      actionId: typeof m['actionId'] === 'string' && m['actionId'] ? String(m['actionId']) : undefined,
      text: typeof m['text'] === 'string' && m['text'] ? String(m['text']) : undefined,
      tones: (m['tones'] as Column['tones']) ?? null,
      valueLabels: (m['valueLabels'] as Column['valueLabels']) ?? null,
      icons: (m['icons'] as Column['icons']) ?? null,
      toneWhen: Array.isArray(m['toneWhen']) ? (m['toneWhen'] as ToneRule[]) : null,
      aggregate: typeof m['aggregate'] === 'string' && m['aggregate'] ? String(m['aggregate']) : undefined,
      align: typeof m['align'] === 'string' ? m['align'] : undefined,
      width: typeof m['width'] === 'string' && m['width'].trim() && m['width'] !== 'auto' ? m['width'] : undefined,
      flexGrow: m['flexGrow'] === undefined || m['flexGrow'] === null ? undefined : String(m['flexGrow']),
    }))
  const cols = flat.length ? flat : Object.keys(rows[0] ?? {}).map((k) => ({ id: k, label: k }))
  // internal columns (_select — the server-side detail editor's Edit —, _rowNumber…) are wire plumbing, not data
  return cols.filter((c) => !c.id.startsWith('_'))
}

const plainText = (v: unknown, c?: Column): string => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'boolean') return v ? tx('yes') : tx('no')
  // a free-form map (a row record's Map<String, String>) reads as its entries
  if (isFreeMap(v)) return mapCellText(v)
  if (typeof v === 'object' && ('message' in (v as Dict) || 'value' in (v as Dict))) return listingCellText(v, c?.valueLabels, c)
  if (typeof v === 'object') return String((v as Dict)['label'] ?? (v as Dict)['name'] ?? JSON.stringify(v))
  return listingCellText(v, c?.valueLabels, c)
}

/**
 * A grid field cell's value as the listing draws it: a STATUS (a `Status` object `{type, message}`,
 * a column's `tones`, a status word) is a Primer Label in its tone, a value with an icon
 * (`@IconFor`) its icon and label, a value a rule matches (`@ToneWhen`) toned; the rest is text.
 */
export function GridCellValue({ value, column, row }: { value: unknown; column?: Column; row?: Dict }) {
  const text = plainText(value, column)
  const icon = column?.icons && row ? cellIcon({ id: column.id, icons: column.icons, valueLabels: column.valueLabels }, row) : null
  if (icon) {
    return (
      <span className="mateu-cell-icon" title={icon.label} style={icon.tone ? { color: TONE_FG[icon.tone] } : undefined}>
        <WireIcon token={icon.icon} label={icon.label} />
        <span className="mateu-cell-icon__label" aria-hidden>{icon.label}</span>
      </span>
    )
  }
  const ruled = column?.toneWhen?.length && row ? firstRuleTone(column.toneWhen, row) : null
  const tone = column ? cellTone(value, { tones: column.tones ?? null, dataType: column.dataType ?? '' }) : null
  if (tone) return <Label variant={labelVariantOf({ color: ruled ?? tone })}>{text}</Label>
  if (ruled) return <span className="mateu-cell-toned" data-tone={ruled} style={{ color: TONE_FG[ruled] }}>{text}</span>
  return <>{text}</>
}
const cellText = (v: unknown, c?: Column): string => plainText(v, c)

/**
 * A grid field (`@Stereotype(grid)`, a list of rows): a Primer-styled table. Editable columns
 * (`@InlineEditing`) edit in place, rows are added and removed; `@OnRowSelected` runs its action
 * with `_clickedRow` on a row click (read-only grids too).
 */
export function GridField({ label, columns, rows, editable, inlineEditing, onChange, onRowSelected, onCellAction, rowSelectionShortcut, selection, onSelectionChange, cellErrors, onAdd, changes = { add: true, delete: true } }: {
  label: string; columns: Column[]; rows: Dict[]; editable: boolean; inlineEditing: boolean
  /** a refused form action: the broken cells of a grid edited in its rows (row key → column → message) */
  cellErrors?: Record<string, Record<string, string>>
  /** "+" of a grid edited in its rows: the server adds the row, with the defaults of its type */
  onAdd?: () => void
  /** what the list lets be done with its rows (@NotCreatable / @NotDeletable) */
  changes?: { add: boolean; delete: boolean }
  onChange: (rows: Dict[]) => void; onRowSelected?: (row: Dict) => void
  /** a button column pressed: its action, the row as the parameters (the web's button cell) */
  onCellAction?: (actionId: string, row: Dict) => void
  /** @OnRowSelected(shortcut = "ctrl+shift"): the combination plus a digit selects that row */
  rowSelectionShortcut?: string
  /** rows selected with a checkbox column (a grid with a bulk bar — read-only too): the selected rows */
  selection?: Dict[]
  onSelectionChange?: (rows: Dict[]) => void
}) {
  const [selected, setSelected] = useState(-1)
  const current = useRef({ rows, onRowSelected })
  current.current = { rows, onRowSelected }
  useEffect(() => {
    if (!rowSelectionShortcut) return
    const onKey = (e: KeyboardEvent) => {
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1]
      if (!digit || !modifiersMatch(rowSelectionShortcut, e)) return
      const i = Number(digit) - 1
      const { rows: rs, onRowSelected: select } = current.current
      if (!select || !rs[i]) return
      e.preventDefault()
      setSelected(i)
      select(rs[i])
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [rowSelectionShortcut])
  const canEdit = (c: Column) => editable && (inlineEditing || c.editable === true) && c.editable !== false
  const anyEditable = editable && columns.some(canEdit)
  const put = (i: number, id: string, v: unknown) => onChange(rows.map((r, j) => (j === i ? { ...r, [id]: v } : r)))
  // a grid edited in its rows: the new row carries an id of its own and `_initial` (left as it came,
  // the server drops it), and its first cell takes the focus
  const box = useRef<HTMLDivElement>(null)
  const add = () => {
    if (!changes.add) return
    if (inlineEditing) pendingRowFocus = { grid: label, row: rows.length }
    if (inlineEditing && onAdd) return onAdd()
    onChange([...rows, inlineEditing ? newBlankRow(columns) : Object.fromEntries(columns.map((c) => [c.id, null]))])
  }
  const remove = (i: number) => onChange(withoutRow(rows, i))
  useEffect(() => {
    const want = pendingRowFocus
    if (!want || want.grid !== label || want.row >= rows.length) return
    pendingRowFocus = null
    box.current?.querySelector<HTMLElement>(`[data-row="${want.row}"]`)?.querySelector<HTMLElement>(CONTROL)?.focus()
  })
  // how wide the grid is: where its cells do not fit side by side, every row is a stacked form
  const [width, setWidth] = useState(() => lastWidths.get(label) ?? 0)
  useEffect(() => {
    if (!inlineEditing || !box.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const measured = Math.round(entries[0]?.contentRect.width ?? 0)
      lastWidths.set(label, measured)
      setWidth(measured)
    })
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [inlineEditing, label])
  const stacked = inlineEditing && anyEditable && rowsStacked(width, columns)
  // Enter goes down the column (a new row after the last), Escape puts back what the cell held
  const heldOnFocus = useRef<{ key: string; value: unknown } | null>(null)
  const cellKeys = (c: Column, i: number) => inlineEditing && canEdit(c) ? {
    onFocus: () => { heldOnFocus.current = { key: `${i}:${c.id}`, value: rows[i]?.[c.id] } },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !(e.target as HTMLElement).closest('button,select,[role="combobox"],[type="checkbox"]') && !e.nativeEvent.isComposing) {
        e.preventDefault()
        const next = enterFrom(rows, i)
        if (next && 'focus' in next) {
          const target = box.current?.querySelector<HTMLElement>(`[data-row="${next.focus}"][data-col="${CSS.escape(c.id)}"]`)
          target?.querySelector<HTMLElement>(CONTROL)?.focus()
        } else if (next) add()
      } else if (e.key === 'Escape' && heldOnFocus.current?.key === `${i}:${c.id}` && rows[i]?.[c.id] !== heldOnFocus.current.value) {
        e.stopPropagation()
        put(i, c.id, heldOnFocus.current.value)
      }
    },
  } : {}
  const errorOf = (row: Dict, i: number, c: Column): string | undefined => cellErrors?.[rowKey(row, i)]?.[c.id]

  const editor = (c: Column, row: Dict, i: number) => {
    const v = row[c.id]
    const name = `${c.label}, row ${i + 1}`
    const invalid = errorOf(row, i, c) ? 'error' as const : undefined
    const type = c.editorType ?? c.dataType ?? 'text'
    if (type === 'boolean' || type === 'bool' || typeof v === 'boolean') {
      return <Checkbox checked={v === true} aria-label={name} onChange={(e) => put(i, c.id, e.target.checked)} />
    }
    if ((type === 'select' || type === 'combobox' || c.editorOptions) && c.editorOptions?.length) {
      return (
        <Select aria-label={name} validationStatus={invalid} value={v == null ? '' : String(v)} onChange={(e) => put(i, c.id, c.editorOptions!.find((o) => String(o.value) === e.target.value)?.value ?? e.target.value)} size="small">
          <Select.Option value="">—</Select.Option>
          {c.editorOptions.map((o) => <Select.Option key={String(o.value)} value={String(o.value)}>{o.label}</Select.Option>)}
        </Select>
      )
    }
    const numeric = NUMERIC.has(type) || typeof v === 'number'
    const inputType = type === 'date' ? 'date' : type === 'time' ? 'time' : numeric ? 'number' : 'text'
    return (
      <TextInput
        aria-label={name}
        validationStatus={invalid}
        block
        size="small"
        type={inputType}
        step={numeric && type !== 'integer' && type !== 'int' && type !== 'long' ? 'any' : undefined}
        value={v == null ? '' : String(v)}
        onChange={(e) => put(i, c.id, numeric ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)}
      />
    )
  }

  const cell = (c: Column, row: Dict, i: number): React.ReactNode => {
    if (c.actionId && (c.stereotype === 'button' || !canEdit(c))) {
      const text = c.text || cellText(row[c.id], c)
      return <Button size="small" variant="invisible" onClick={() => onCellAction?.(c.actionId!, row)}>{text || c.label}</Button>
    }
    if (!canEdit(c)) return <GridCellValue value={row[c.id]} column={c} row={row} />
    const error = errorOf(row, i, c)
    return (
      <>
        {editor(c, row, i)}
        {error && <Text as="p" size="small" role="alert" style={{ color: 'var(--fgColor-danger)', margin: 'var(--base-size-4) 0 0' }}>{error}</Text>}
      </>
    )
  }

  if (stacked) {
    return (
      <div ref={box} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--base-size-8)' }}>
        <div role="list" aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--base-size-8)' }}>
          {rows.length === 0 && <Text style={{ color: 'var(--fgColor-muted)' }}>{tx('noRows')}</Text>}
          {rows.map((row, i) => (
            <div key={i} role="listitem" className="mateu-grid-stacked-row" style={{
              display: 'flex', flexDirection: 'column', gap: 'var(--base-size-8)', padding: 'var(--base-size-8) var(--base-size-12)',
              border: 'var(--borderWidth-thin) solid var(--borderColor-muted)', borderRadius: 'var(--borderRadius-medium)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text weight="semibold" style={{ color: 'var(--fgColor-muted)' }}>{i + 1}</Text>
                {changes.delete && <IconButton icon={TrashIcon} size="small" variant="invisible" aria-label={tx('removeRowN', { n: i + 1 })} onClick={() => remove(i)} />}
              </div>
              {columns.map((c) => (
                <div key={c.id} data-row={i} data-col={c.id} {...cellKeys(c, i)} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--base-size-4)' }}>
                  <Text size="small" weight="semibold">{c.label}</Text>
                  {cell(c, row, i)}
                </div>
              ))}
            </div>
          ))}
        </div>
        {changes.add && <div><Button size="small" leadingVisual={PlusIcon} onClick={add}>{tx('addRow')}</Button></div>}
      </div>
    )
  }

  const totalled = columns.map((c) => ({ id: c.id, dataType: c.dataType, stereotype: c.stereotype, aggregate: c.aggregate }))
  const totals = totalsOfRows(totalled, rows)
  const footers = totals && buildAggregateFooters(totalled, { aggregates: totals }, undefined)
  // a column that is not edited lines up as the wire says; an editor keeps its own alignment
  // numbers end under their header, typed or read (libs columnAlign, the web renderer's rule)
  const endAligned = (c: Column) => columnAlign(c.align, c.editorType ?? c.dataType, c.stereotype) === 'end'
  const selects = !!onSelectionChange
  const picked = selection ?? []
  const all = selectAllState(picked, rows)
  const selectCell = (row: Dict, i: number) => (
    <td className="mateu-grid-select">
      <Checkbox checked={picked.includes(row)} aria-label={tx('selectRowN', { n: i + 1 })}
        onChange={() => onSelectionChange?.(toggledRow(picked, row))} />
    </td>
  )
  return (
    <div ref={box} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--base-size-8)' }}>
      <div className="mateu-grid-field">
        <table aria-label={label}>
          <thead>
            <tr>
              {selects && (
                <th scope="col" className="mateu-grid-select">
                  <Checkbox checked={all === 'on'} indeterminate={all === 'mixed'} aria-label={tx('selectAllRows')}
                    disabled={rows.length === 0} onChange={() => onSelectionChange?.(toggledAll(picked, rows))} />
                </th>
              )}
              {columns.map((c) => (
                <th key={c.id} scope="col" className={endAligned(c) ? 'end' : undefined}
                  style={canEdit(c) ? (inlineEditing ? { minInlineSize: `${editorWidthRem(c.editorType)}rem` } : undefined) : { minInlineSize: readOnlyColumnMinWidth(c.label, rows.map((r) => r[c.id])), ...(editable ? null : { width: fixedColumnWidth(c, columns) }) }}>
                  {c.label}
                </th>
              ))}
              {anyEditable && <th scope="col"><VisuallyHidden>{tx('actions')}</VisuallyHidden></th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={columns.length + (anyEditable ? 1 : 0) + (selects ? 1 : 0)}><Text style={{ color: 'var(--fgColor-muted)' }}>{tx('noRows')}</Text></td></tr>
            )}
            {rows.map((row, i) => (
              <tr
                key={i}
                className={[onRowSelected ? 'clickable' : '', selects && picked.includes(row) ? 'selected' : ''].filter(Boolean).join(' ') || undefined}
                aria-selected={onRowSelected ? i === selected : undefined}
                tabIndex={onRowSelected ? 0 : undefined}
                onClick={(e) => {
                  if (!onRowSelected || (e.target as HTMLElement).closest('input,select,button,label')) return
                  setSelected(i)
                  onRowSelected(row)
                }}
                onKeyDown={(e) => {
                  if (onRowSelected && e.key === 'Enter' && e.target === e.currentTarget) { setSelected(i); onRowSelected(row) }
                }}
              >
                {selects && selectCell(row, i)}
                {columns.map((c) => <td key={c.id} className={endAligned(c) ? 'end' : undefined} data-row={i} data-col={c.id} {...cellKeys(c, i)}>{cell(c, row, i)}</td>)}
                {anyEditable && (
                  <td className="actions">
                    {changes.delete && <IconButton icon={TrashIcon} size="small" variant="invisible" aria-label={tx('removeRowN', { n: i + 1 })} onClick={() => remove(i)} />}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          {footers && (
            <tfoot>
              <tr>
                {selects && <td />}
                {columns.map((c) => <td key={c.id} className={endAligned(c) ? 'end' : undefined}>{footers[c.id] ?? ''}</td>)}
                {anyEditable && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {anyEditable && changes.add && <div><Button size="small" leadingVisual={PlusIcon} onClick={add}>{tx('addRow')}</Button></div>}
    </div>
  )
}
