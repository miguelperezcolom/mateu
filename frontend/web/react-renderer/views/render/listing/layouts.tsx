import React, { useEffect, useState } from 'react'
import { ActionList, Avatar, Label, Stack, Text, TreeView } from '@kit'
import { cellText, rowCellText } from '@rn/renderer/cellText'
import { cardLayoutOf, listColumns, listRowModel, pictureUrlOf, type ColDef } from '@rn/renderer/crudListing'
import { labelVariantOf } from '../looks'
import { ComponentRenderer } from '../ComponentRenderer'
import { childrenOf, type Dict, type Row } from '@mr/listing/rows'
import { tx } from '@mr/i18n/texts'
import { RowPick, type Pick } from './RowPick'

/** gridLayout = cards: one bordered box per row, its picture and title first (the title opens it). */
export function Cards({ rows, defs, cellOf, pick }: { rows: Row[]; defs: ColDef[]; cellOf: (r: Row, c: ColDef) => React.ReactNode; pick?: Pick }) {
  const { picture, columns } = cardLayoutOf(defs)
  const [head, ...rest] = columns
  return (
    <div style={{ gridArea: 'table', display: 'grid', gap: 'var(--stack-gap-normal)', gridTemplateColumns: 'repeat(auto-fill, minmax(min(16rem, 100%), 1fr))' }}>
      {rows.map((row) => {
        const src = picture ? pictureUrlOf(row[picture.fieldId]) : undefined
        return (
          <div key={String(row['__mateuRowKey'])} className="mateu-listing-card" style={{ border: 'var(--borderWidth-thin) solid var(--borderColor-default)', borderRadius: 'var(--borderRadius-medium)', background: 'var(--bgColor-default)', overflow: 'hidden' }}>
            {src && <img src={src} alt="" style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', display: 'block' }} />}
            <div style={{ padding: 'var(--base-size-16)', display: 'grid', gap: 'var(--base-size-4)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--base-size-8)' }}>
                {pick && <RowPick pick={pick} row={row} name={head ? rowCellText(row, head) : ''} />}
                {head && <Text weight="semibold">{cellOf(row, head)}</Text>}
              </div>
              {rest.map((c) => (
                <div key={c.fieldId} style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--base-size-8)' }}>
                  <Text size="small" style={{ color: 'var(--fgColor-muted)', flexShrink: 0, maxWidth: '50%' }}>{c.label}</Text>
                  <Text size="small" style={{ minWidth: 0, textAlign: 'end', overflowWrap: 'anywhere' }}>{cellOf(row, c)}</Text>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** gridLayout = list (and masterDetail's rail): Primer's ActionList, the row's headline, line and chips. */
export function List({ rows, defs, onOpen, opens, selected, label, pick }: {
  rows: Row[]; defs: ColDef[]; onOpen: (r: Row) => void
  /** Whether the row opens (a `viewable: false` row does not). */
  opens?: (r: Row) => boolean
  /** The row on screen that is the selected one (a collection-detail page's). */
  selected?: (r: Row) => boolean
  label?: string
  /** Row boxes (rowsSelectionEnabled): each box beside its item, not inside it (the item is what opens). */
  pick?: Pick
}) {
  const item = (row: Row) => {
    const model = listRowModel(row, defs, (v, c) => cellText(v, c.valueLabels, c as never))
    const isSelected = !!selected?.(row)
    const canOpen = opens ? opens(row) : true
    return (
      <ActionList.Item key={String(row['__mateuRowKey'])} active={isSelected || undefined} aria-current={isSelected || undefined}
        onSelect={canOpen ? () => onOpen(row) : undefined}>
        {model.leading && <ActionList.LeadingVisual><Avatar src={model.leading} alt="" /></ActionList.LeadingVisual>}
        {model.headline}
        {model.supporting && <ActionList.Description variant="block">{model.supporting}</ActionList.Description>}
        {model.chips.length > 0 && (
          <ActionList.TrailingVisual>
            <Stack direction="horizontal" gap="condensed">
              {model.chips.map((c, i) => <Label key={i} variant={labelVariantOf({ color: c.tone })}>{c.label}</Label>)}
            </Stack>
          </ActionList.TrailingVisual>
        )}
      </ActionList.Item>
    )
  }
  return (
    <div style={{ gridArea: 'table', border: 'var(--borderWidth-thin) solid var(--borderColor-default)', borderRadius: 'var(--borderRadius-medium)' }}>
      {pick ? rows.map((row, i) => (
        <div key={String(row['__mateuRowKey'])} style={{ display: 'flex', alignItems: 'center', gap: 'var(--base-size-8)', paddingInlineStart: 'var(--base-size-12)', borderTop: i ? 'var(--borderWidth-thin) solid var(--borderColor-muted)' : undefined }}>
          <RowPick pick={pick} row={row} name={listRowModel(row, defs, (v, c) => cellText(v, c.valueLabels, c as never)).headline} />
          <div style={{ flex: 1, minWidth: 0 }}><ActionList aria-label={label}>{item(row)}</ActionList></div>
        </div>
      )) : <ActionList showDividers aria-label={label}>{rows.map(item)}</ActionList>}
    </div>
  )
}

/**
 * gridLayout = masterDetail: the rows as a list (the compact columns), the selected row's every
 * column beside it — side by side where there is room, the detail under the list on a narrow screen.
 */
export function MasterDetail({ rows, defs, cellOf }: { rows: Row[]; defs: ColDef[]; cellOf: (r: Row, c: ColDef) => React.ReactNode }) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const selected = rows.find((r) => String(r['__mateuRowKey']) === selectedKey)
  const rail = listColumns(defs)
  const [head, ...rest] = rail
  return (
    <div style={{ gridArea: 'table', display: 'flex', flexWrap: 'wrap', border: 'var(--borderWidth-thin) solid var(--borderColor-default)', borderRadius: 'var(--borderRadius-medium)', minHeight: '20rem' }}>
      <div style={{ flex: '1 0 16rem', maxWidth: '100%', borderInlineEnd: 'var(--borderWidth-thin) solid var(--borderColor-default)' }}>
        <ActionList showDividers selectionVariant="single" role="listbox" aria-label={tx('rows')}>
          {rows.map((row) => {
            const key = String(row['__mateuRowKey'])
            return (
              <ActionList.Item key={key} role="option" selected={key === selectedKey} aria-selected={key === selectedKey} onSelect={() => setSelectedKey(key)}>
                {head ? rowCellText(row, head) : key}
                {rest.length > 0 && (
                  <ActionList.Description variant="block">
                    {rest.map((c) => rowCellText(row, c)).filter(Boolean).join(' · ')}
                  </ActionList.Description>
                )}
              </ActionList.Item>
            )
          })}
        </ActionList>
      </div>
      <section aria-label={tx('detail')} style={{ flex: '1000 1 20rem', minWidth: 'min(20rem, 100%)', padding: 'var(--base-size-16)' }}>
        {selected ? (
          <dl style={{ margin: 0, display: 'grid', gap: 'var(--base-size-12)' }}>
            {defs.map((c) => (
              <div key={c.fieldId}>
                <dt><Text size="small" style={{ color: 'var(--fgColor-muted)', flexShrink: 0, maxWidth: '50%' }}>{c.label}</Text></dt>
                <dd style={{ margin: 0 }}>{cellOf(selected, c)}</dd>
              </div>
            ))}
          </dl>
        ) : <Text style={{ color: 'var(--fgColor-muted)' }}>{tx('selectRowForDetails')}</Text>}
      </section>
    </div>
  )
}

/**
 * gridLayout = tree: rows that carry a self-referential `children` list, as Primer's TreeView —
 * each node the row's name with its other compact columns beside it; a node that opens (a row
 * action, a selector's Select) does so, the others unfold.
 */
export function TreeListing({ rows, defs, label, onOpen, opens, selected, selectLabel }: {
  rows: Row[]; defs: ColDef[]; label: string; onOpen: (r: Row) => void; opens: (r: Row) => boolean
  /** The row on screen that is the selected one (a collection-detail page's): the tree's current node. */
  selected?: (r: Row) => boolean
  selectLabel?: string
}) {
  const [head, ...rest] = listColumns(defs)
  const node = (row: Row, path: string): React.ReactNode => {
    const kids = childrenOf(row)
    const name = head ? rowCellText(row, head) : path
    const secondary = rest.map((c) => rowCellText(row, c)).filter(Boolean).join(' · ')
    const canOpen = opens(row)
    // a selector's tree (a lookup's dialog): pressing the item — click, Enter — picks the row; the
    // trailing visual is decorative (aria-hidden), so no control may live there
    return (
      <TreeView.Item key={path} id={treeItemId(path)} defaultExpanded current={!!selected?.(row) || undefined}
        onSelect={canOpen ? () => { pendingTreeFocus = { id: treeItemId(path), until: Date.now() + 10_000 }; onOpen(row) } : undefined}>
        {name || '—'}
        {secondary && (
          <TreeView.TrailingVisual>
            <Text size="small" style={{ color: 'var(--fgColor-muted)' }}>{secondary}</Text>
          </TreeView.TrailingVisual>
        )}
        {canOpen && selectLabel && <span className="sr-only">, press to {selectLabel.toLowerCase()}</span>}
        {kids.length > 0 && <TreeView.SubTree>{kids.map((k, i) => node(k, `${path}.${i}`))}</TreeView.SubTree>}
      </TreeView.Item>
    )
  }
  // opening a node re-renders the page around the tree: the focus goes back to the node opened
  // (a keyboard user stays where they were), once the new tree is on screen
  useEffect(() => {
    if (!pendingTreeFocus) return
    if (Date.now() > pendingTreeFocus.until) { pendingTreeFocus = null; return }
    const active = document.activeElement
    if (active && active !== document.body && active.isConnected) return
    const el = document.getElementById(pendingTreeFocus.id)
    if (!el) return
    pendingTreeFocus = null
    // a web component's node (ui5-tree-item) takes the focus on the item inside its shadow root,
    // which it may draw a frame later
    const focusIt = () => (el.shadowRoot?.querySelector<HTMLElement>('[role="treeitem"]') ?? el).focus({ preventScroll: true })
    focusIt()
    if (document.activeElement === document.body) requestAnimationFrame(() => requestAnimationFrame(focusIt))
  })
  return (
    <div style={{ gridArea: 'table', border: 'var(--borderWidth-thin) solid var(--borderColor-default)', borderRadius: 'var(--borderRadius-medium)', padding: 'var(--base-size-8)' }}>
      <TreeView aria-label={label}>{rows.map((r, i) => node(r, String(r['__mateuRowKey'] ?? i)))}</TreeView>
    </div>
  )
}

/** The node a press opened (its DOM id), focused again once the page re-renders. */
let pendingTreeFocus: { id: string; until: number } | null = null

/** A DOM id for a tree node (a row key may carry `#`, spaces…). */
const treeItemId = (path: string): string => 'mateu-tree-' + path.replace(/[^A-Za-z0-9_-]/g, '_')

/** A row's @Details: a component the server built (drawn as one), else its text. */
export function RowDetail({ value, state, data }: { value: unknown; state: Dict; data?: unknown }) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value === 'object' && (value as Dict)['type']) return <ComponentRenderer component={value as Dict} state={state} data={data} />
  const text = typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value)
  return <pre style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 'var(--text-body-size-small)' }}>{text}</pre>
}
