import React, { useEffect, useRef, useState } from 'react'
import { Avatar, Button, Checkbox, Label, Link, Select, Text, TextInput } from '@kit'
import { CheckIcon } from '@kit/icons'
import { cellText } from '@rn/renderer/cellText'
import { cellTone, pictureUrlOf, type ColDef } from '@rn/renderer/crudListing'
import { cellIcon, firstRuleTone } from '@rn/core/toneRules'
import { WireIcon } from '../catalogue/display/shared'
import { dragMimeOf } from '@infra/ui/dragAndDrop.ts'
import { formatNumberCell } from '@infra/ui/columnAlign.ts'
import { lookupCellValue } from '@infra/ui/lookupLabel.ts'
import { barGeometry } from '@infra/ui/barCell.ts'
import { useController } from '@mr/render/ViewHost'
import { actionScopeOf, rowActionNodes } from '@rn/core/actionMenus'
import { RowActionsMenu, useActionRunner } from '../actions/ActionMenus'
import { labelVariantOf } from '../looks'
import { TONE_FG } from './tones'
import { carriedIds, makeRowDraggable, rowElementOf } from './rowDrag'
import { NUMERIC, isBool, withoutRowKey, type Dict, type Row } from '@mr/listing/rows'
import { tx } from '@mr/i18n/texts'
import { rowIdOf } from '@rn/core/collectionMemory'

export interface CellContext {
  /** The column that names the row: the row header, the link that opens it, the drag handle. */
  linkColumn?: ColDef
  editorOf: (fieldId: string) => Dict
  opensRow: (row: Row) => boolean
  openRow: (row: Row) => void
  /** @DragRows: the type rows travel as, and the selection a drag carries. */
  dragType: string
  selectedIds: string[]
  /**
   * How a row is drawn as a whole (wave 1 §2): its tone (rowToneWhen / @RowStatus — the coloured
   * edge + light wash, listing.css), whether it starts a span group (a stronger rule above it) and
   * the span group's columns left blank on it (the row keeps its data, selection, click and editing).
   */
  rowLook: (row: Row) => RowLook
}

export interface RowLook { tone: string | null; groupStart: boolean; blank: string[] }

/** A boolean cell: a check or a dash, named for a screen reader (never "true"/"false"). */
function BoolCell({ value }: { value: unknown }) {
  const on = value === true || value === 'true'
  return on
    ? <span role="img" aria-label={tx('yes')} style={{ color: 'var(--fgColor-success)' }}><CheckIcon /></span>
    : <span role="img" aria-label={tx('no')} style={{ color: 'var(--fgColor-muted)' }}>—</span>
}

/** @DragRows: what the naming cell shows, making the row that holds it draggable (rowDrag.ts). */
function RowDragMark({ mime, ids, children }: { mime: string; ids: string[]; children: React.ReactNode }) {
  const ref = useRef<HTMLSpanElement | null>(null)
  const carried = useRef(ids)
  carried.current = ids
  useEffect(() => {
    const row = ref.current && (rowElementOf<HTMLElement>(ref.current) ?? ref.current)
    return row ? makeRowDraggable(row, mime, () => carried.current) : undefined
  }, [mime])
  return <span ref={ref} title={tx('dragToMove')}>{children}</span>
}

/**
 * A `bar` cell: a full-width track with the block at its offset, in the value's tone (accent when
 * none), named by its label. Where the block goes is libs/mateu's barCell.ts — the web's own rule,
 * held to conformance/client/bar-cells.json.
 */
export function BarCell({ value }: { value: unknown }) {
  const bar = barGeometry(value)
  if (!bar) return null
  return (
    <span className="mateu-bar-cell" role="img" aria-label={bar.label} title={bar.label} data-tone={bar.tone ?? undefined}
      style={{ position: 'relative', display: 'block', width: '100%', minWidth: '4rem', height: '0.75rem', borderRadius: 'var(--borderRadius-small, 3px)', background: 'var(--bgColor-neutral-muted)' }}>
      <span className="mateu-bar-block"
        style={{ position: 'absolute', top: 0, bottom: 0, left: `${bar.left}%`, width: `${bar.width}%`, minWidth: 2, borderRadius: 'inherit', background: bar.tone ? TONE_FG[bar.tone] : 'var(--bgColor-accent-emphasis)' }} />
    </span>
  )
}

/** What a cell shows: an editor, a picture, a status label, a check, the row's link, a cell action, or the text. */
export function useCellRenderer(ctx: CellContext) {
  const controller = useController()
  const plain = (row: Row, col: ColDef, text: string): React.ReactNode => {
    const value = row[col.fieldId]
    // an icon by value (GridColumn.icons): the icon in its tone, named by its label, then the label
    const icon = col.icons ? cellIcon({ id: col.fieldId, icons: col.icons, valueLabels: col.valueLabels }, row) : null
    if (icon) {
      return (
        <span className="mateu-cell-icon" title={icon.label} style={icon.tone ? { color: TONE_FG[icon.tone] } : undefined}>
          <WireIcon token={icon.icon} label={icon.label} />
          <span className="mateu-cell-icon__label" aria-hidden>{icon.label}</span>
        </span>
      )
    }
    // a cell tone rule (GridColumn.toneWhen) wins over a status value's own tone
    const ruled = col.toneWhen?.length ? firstRuleTone(col.toneWhen, row) : null
    const tone = cellTone(value, col)
    if (tone) return <Label variant={labelVariantOf({ color: ruled ?? tone })}>{text}</Label>
    if (ruled && !isBool(col.dataType, value) && !col.cellAction) {
      return <span className="mateu-cell-toned" data-tone={ruled} style={{ color: TONE_FG[ruled] }}>{text}</span>
    }
    if (isBool(col.dataType, value)) return <BoolCell value={value} />
    if (col.cellAction) return <Button size="small" onClick={() => void controller.runAction(col.cellAction, { ...withoutRowKey(row) })}>{text || col.label}</Button>
    return text
  }
  // the row's opening control carries the row's id: Back focuses and highlights it (listing/collections)
  const link = (row: Row, text: string): React.ReactNode =>
    ctx.opensRow(row)
      ? <span data-mateu-row-id={rowIdOf(withoutRowKey(row)) || undefined}><Link as="button" type="button" onClick={() => ctx.openRow(row)} className="mateu-cell-link" style={{ textAlign: 'start' }}>{text || tx('open')}</Link></span>
      : text
  const handle = (row: Row, content: React.ReactNode): React.ReactNode => {
    if (!ctx.dragType) return content
    return <RowDragMark mime={dragMimeOf(ctx.dragType)} ids={carriedIds(String(row['id'] ?? ''), ctx.selectedIds)}>{content}</RowDragMark>
  }
  // the row header: its picture (leadingPath), its link, its second line (captionPath), its status
  const header = (row: Row, col: ColDef, text: string): React.ReactNode => {
    const picture = col.leadingPath ? pictureUrlOf(row[col.leadingPath]) : undefined
    const caption = col.captionPath ? String(row[col.captionPath] ?? '') : ''
    const tone = ctx.rowLook(row).tone
    const linked = handle(row, link(row, text))
    // a record changed offline and not accepted by the server yet (OfflineSession marks the search answer)
    const main = row['_mateuNotSynced'] ? <span className="mateu-not-synced-cell">{linked} <Label variant="attention" size="small">{tx('offlineNotSynced')}</Label></span> : linked
    if (!picture && !caption && !tone) return main
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--base-size-8)', minWidth: 0 }}>
        {tone && <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', background: TONE_FG[tone] }} />}
        {tone && <span className="sr-only">{tone}</span>}
        {picture && <Avatar src={picture} size={24} alt="" />}
        <span style={{ display: 'grid', minWidth: 0 }}>
          <span>{main}</span>
          {caption && <Text size="small" style={{ color: 'var(--fgColor-muted)' }}>{caption}</Text>}
        </span>
      </span>
    )
  }
  // every cell carries its row's look, so the row (a <tr>, a record's <tbody>, a UI5 table row) is
  // drawn by listing.css through :has() whatever markup the design system's table writes
  const marked = (row: Row, content: React.ReactNode): React.ReactNode => {
    const look = ctx.rowLook(row)
    if (!look.tone && !look.groupStart) return content
    return <span className="mateu-row-look" data-mateu-row-tone={look.tone ?? undefined} data-mateu-group-start={look.groupStart ? '' : undefined}>{content}</span>
  }
  return (row: Row, col: ColDef): React.ReactNode => marked(row, cellContent(row, col))
  function cellContent(row: Row, col: ColDef): React.ReactNode {
    const value = row[col.fieldId]
    if (col.editable) return <EditableCell row={row} col={col} editor={ctx.editorOf(col.fieldId)} />
    // groupDisplay "span": the group's columns are blank on the rows that do not start a group
    if (ctx.rowLook(row).blank.includes(col.fieldId)) return null
    if (col.stereotype === 'image') {
      const src = pictureUrlOf(value)
      return src ? <Avatar src={src} size={24} alt="" square /> : null
    }
    // a Bar: a block on a track at its offset (a trace's waterfall, a share, a progress)
    if (col.dataType === 'bar') return <BarCell value={value} />
    // a number in the page's locale, grouped, at most two decimals — the web renderer's own rule
    // a @Lookup column draws the row's label (labelPath), the id stays the value
    const drawn = lookupCellValue(row, col, value)
    const number = formatNumberCell(drawn, col.dataType, document.documentElement.lang || undefined)
    const text = number !== drawn ? String(number) : cellText(drawn, col.valueLabels, col)
    const shown = col === ctx.linkColumn ? header(row, col, text) : plain(row, col, text)
    const tip = col.tooltipPath ? String(row[col.tooltipPath] ?? '') : ''
    // one line, a long value cut with an ellipsis and whole in the tooltip (the web renderer's rule;
    // the wrapCellContent look lets it wrap instead)
    return <span className="mateu-cell-text" title={tip || text || undefined}>{shown}</span>
  }
}

/**
 * An @InlineEditing cell: the editor its column asks for, committed on the user's own change event
 * (never on a value notification), for the row the edit started on, and only when the value really
 * changed — then the crud's `update-row` with `_editedRow` and `_editedField` (the server writes that
 * one cell over the stored record), and the listing searches again.
 */
export function EditableCell({ row, col, editor }: { row: Row; col: ColDef; editor: Dict }) {
  const controller = useController()
  const original = row[col.fieldId]
  const [value, setValue] = useState<unknown>(original)
  useEffect(() => setValue(original), [original])
  const commit = async (v: unknown) => {
    if (String(v ?? '') === String(original ?? '')) return
    const edited = { ...withoutRowKey(row), [col.fieldId]: v }
    await controller.runAction('update-row', { _editedRow: edited, _editedField: col.fieldId })
    void controller.runAction('search')
  }
  const type = String(editor['editorType'] ?? col.dataType ?? 'string')
  const label = `${col.label}`
  const options = (((editor['editorOptions'] as Dict[] | undefined) ?? (editor['options'] as Dict[] | undefined)) ?? [])
    .map((o) => ({ value: String(o['value'] ?? ''), label: String(o['label'] ?? o['value'] ?? '') }))
  if (type === 'bool' || type === 'boolean' || typeof original === 'boolean') {
    return <Checkbox aria-label={label} checked={value === true || value === 'true'} onChange={(e) => { setValue(e.target.checked); void commit(e.target.checked) }} />
  }
  if (options.length > 0 || type === 'select' || type === 'enum') {
    return (
      <Select size="small" block aria-label={label} value={String(value ?? '')} onChange={(e) => { setValue(e.target.value); void commit(e.target.value) }}>
        {options.map((o) => <Select.Option key={o.value} value={o.value}>{o.label}</Select.Option>)}
      </Select>
    )
  }
  const numeric = NUMERIC.has(type) || typeof original === 'number'
  return (
    <TextInput
      size="small"
      block
      aria-label={label}
      type={numeric ? 'number' : type === 'date' ? 'date' : 'text'}
      step={numeric ? 'any' : undefined}
      value={String(value ?? '')}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => void commit(numeric ? (value === '' ? null : Number(value)) : value)}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
      style={{ width: '100%', textAlign: numeric ? 'end' : undefined }}
    />
  )
}

/** The row's actions (an action / actionGroup / menu column): a kebab menu, Primer's row-actions pattern. */
export function RowActions({ row, actionColumns }: { row: Row; actionColumns: Dict[] }) {
  const controller = useController()
  const clicked = withoutRowKey(row)
  // a row's actions: sections, submenus, the server's per-row disabled with its reason, confirm
  const onRun = useActionRunner({ state: clicked }, (actionId) => void controller.runAction(actionId, { _clickedRow: clicked }))
  const nodes = rowActionNodes(row as Dict, actionColumns.map((cm) => String(cm['id'] ?? '')))
  return <RowActionsMenu nodes={nodes} scope={actionScopeOf({ state: controller.currentComponentState as Dict })} onRun={onRun} />
}
