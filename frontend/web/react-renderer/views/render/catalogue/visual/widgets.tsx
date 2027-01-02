import React, { useEffect, useState } from 'react'
import { Button, IconButton, Label, Link, Text } from '@kit'
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, LocationIcon, PlusIcon } from '@kit/icons'
import { mapRows, markerParameters, type MapMeta } from '@rn/renderer/mapRows'
import { gridCellParameters, gridCellText, gridHeader, gridRowsOf, visibleTreeRows } from '@rn/renderer/wireWidgets'
import { openBranchesOf } from '@rn/core/treeRows'
import { addOnTotal, fmtAmount, toggleAddOn } from '@rn/renderer/displayModels'
import { initialPaymentMethod } from '@rn/renderer/displayFigures'
import { parseBpmn, type Diagram } from '@rn/renderer/diagrams'
import { treeKey } from './treeKey'
import { useController } from '@mr/render/ViewHost'
import { ComponentRenderer } from '../../ComponentRenderer'
import { BOX_STYLE, styleOf } from '@mr/render/styleOf'
import type { CatalogueProps } from '../types'
import { activate, arr, colorOf, str, toneBg, toneFg, toneOf, type Dict } from './common'
import { TileMap } from './tileMap'
import { tx } from '@mr/i18n/texts'

// ── Map ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * Map: the tile map (tileMap.tsx — OpenStreetMap, or the wire's own `tileUrl` + `attribution`) with
 * the markers on it, and under it the same markers as a list — what a screen reader and a keyboard
 * read: each opens OpenStreetMap centred on it, and a marker with markerActionId runs it with `_markerId`.
 */
export function MapView({ component, metadata }: CatalogueProps) {
  const controller = useController()
  const rows = mapRows(metadata as unknown as MapMeta)
  const run = (r: (typeof rows)[number]) => void controller.runAction(String(metadata['markerActionId']), markerParameters(r))
  const { height, ...box } = styleOf(component, BOX_STYLE)
  const h = typeof height === 'string' && /^\d+px$/.test(height) ? parseInt(height, 10) : 360
  const markers = (arr<Dict>(metadata['markers'])).map((m, i) => ({
    id: str(m['id']) || String(i),
    latitude: Number(m['latitude']),
    longitude: Number(m['longitude']),
    label: str(m['label']) || str(m['id']),
    color: str(m['color']) || undefined,
    actionable: !!metadata['markerActionId'],
  })).filter((m) => Number.isFinite(m.latitude) && Number.isFinite(m.longitude))
  return (
    <div style={{ display: 'grid', gap: 'var(--base-size-8)', ...box }}>
      <TileMap position={metadata['position'] as string | null} zoom={metadata['zoom'] as string | null} markers={markers}
        tileUrl={metadata['tileUrl'] as string | null} attribution={metadata['attribution'] as string | null} height={h}
        onMarker={(m) => { const r = rows.find((x) => x.markerId === m.id) ?? rows[markers.findIndex((x) => x.id === m.id)]; if (r) run(r) }} />
      {rows.length > 0 && (
        // folded under the map: the keyboard's and the screen reader's way to the markers, without a
        // second copy of a page's own list of the same places
        <details className="mv-map-list">
        <summary style={{ cursor: 'pointer', font: 'var(--text-body-shorthand-small)', color: 'var(--fgColor-muted)', padding: 'var(--base-size-4) 0' }}>
          {tx('mapLocations')} ({rows.length})
        </summary>
        <ul className="mv-box" style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label={tx('mapLocations')}>
          {rows.map((r, i) => (
            <li key={r.key} className="mv-row" style={{ padding: 'var(--base-size-8) var(--base-size-12)', borderTop: i ? 'var(--borderWidth-thin) solid var(--borderColor-muted)' : undefined }}>
              <span style={{ color: colorOf(r.markerId ? undefined : 'neutral', 'var(--fgColor-danger)') }}><LocationIcon /></span>
              <span style={{ flex: 1, display: 'grid' }}>
                {r.actionable
                  ? <Link as="button" onClick={() => run(r)} style={{ textAlign: 'left', fontWeight: 600 }}>{r.label}</Link>
                  : <Text weight="semibold">{r.label}</Text>}
                {r.description && <Text size="small" className="mv-muted">{r.description}</Text>}
              </span>
              <Link href={r.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12 }}>
                {r.latitude.toFixed(4)}, {r.longitude.toFixed(4)} ↗
              </Link>
            </li>
          ))}
        </ul>
        </details>
      )}
    </div>
  )
}

// ── Grid ──────────────────────────────────────────────────────────────────────────────────────────

/** The branches open in a tree grid, kept by view: an answer draws the view anew and they stay open. */
function useOpenBranches(controller: object, grid: string) {
  const [, redraw] = useState(0)
  const expanded = openBranchesOf(controller, grid)
  const toggle = (key: string) => {
    if (!expanded.delete(key)) expanded.add(key)
    redraw((n) => n + 1)
  }
  return [expanded, toggle] as const
}

/** Grid (a plain table of rows, with column groups and an optional tree): the RN core's header/rows/cell text. */
export function Grid({ component, state, data, metadata: m }: CatalogueProps) {
  const controller = useController()
  const { leaves: columns, groups } = gridHeader(component)
  const tree = m['tree'] === true
  const [expanded, toggle] = useOpenBranches(controller, String(component['id'] ?? columns.map((c) => c.id).join()))
  const all = gridRowsOf(component, state, data)
  const rows = tree ? visibleTreeRows(all, expanded) : all.map((row, i) => ({ row, depth: 0, key: String(i), hasChildren: false }))
  const cls = ['mv-table', m['compact'] && 'mv-compact', m['rowStripes'] && 'mv-stripes', m['columnBorders'] && 'mv-colborders', m['wrapCellContent'] && 'mv-wrap', m['noRowBorder'] && 'mv-norowborder'].filter(Boolean).join(' ')
  const right = (a?: string) => a === 'end' || a === 'right'
  return (
    <div className={m['noBorder'] ? '' : 'mv-box'} style={{ overflowX: 'auto', ...styleOf(component, BOX_STYLE) }}>
      <table className={cls}>
        <thead>
          {groups && <tr>{groups.map((g, i) => <th key={i} colSpan={g.span} style={{ textAlign: 'center' }}>{g.label}</th>)}</tr>}
          <tr>{columns.map((c) => <th key={c.id} scope="col" style={{ textAlign: right(c.align) ? 'right' : 'left', width: c.width }}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={Math.max(1, columns.length)} className="mv-muted">{tx('noData')}</td></tr>}
          {rows.map(({ row, depth, key, hasChildren }) => (
            <tr key={key} aria-level={tree ? depth + 1 : undefined} aria-expanded={tree && hasChildren ? expanded.has(key) : undefined}>
              {columns.map((c, ci) => {
                const keys = tree && ci === 0 ? {
                  tabIndex: 0,
                  onKeyDown: (e: React.KeyboardEvent<HTMLTableCellElement>) => {
                    // a control inside the cell has the focus: the key is its own
                    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
                    const does = treeKey(e.key, { hasChildren, open: expanded.has(key), offers: !!c.actionId, rtl: getComputedStyle(e.currentTarget).direction === 'rtl' })
                    if (!does) return
                    e.preventDefault()
                    if (does === 'run') press()
                    else if (does === 'open' || does === 'close') toggle(key)
                    else {
                      const line = e.currentTarget.parentElement
                      const next = does === 'up' ? line?.previousElementSibling : line?.nextElementSibling
                      next?.querySelector<HTMLElement>('td[tabindex]')?.focus()
                    }
                  },
                } : {}
                const text = gridCellText(row[c.id], c)
                const indent = tree && ci === 0 ? depth * 16 : 0
                const style: React.CSSProperties = { textAlign: right(c.align) ? 'right' : 'left', paddingLeft: indent ? `calc(var(--base-size-12) + ${indent}px)` : undefined }
                const press = () => void controller.runAction(String(c.actionId), gridCellParameters(String(c.actionId), row))
                if (tree && ci === 0 && hasChildren) {
                  const open = expanded.has(key)
                  const Caret = open ? ChevronDownIcon : ChevronRightIcon
                  return (
                    <td key={c.id} style={style} {...keys}>
                      {c.actionId ? (
                        // the text runs the column's action, so the caret opens on its own
                        <>
                          <IconButton variant="invisible" size="small" icon={Caret} aria-label={tx('moreNamed', { name: text })} aria-expanded={open} onClick={() => toggle(key)} />
                          <Link as="button" onClick={press}>{text}</Link>
                        </>
                      ) : (
                        <Button variant="invisible" size="small" leadingVisual={Caret} aria-expanded={open} onClick={() => toggle(key)}
                          style={{ padding: '0 4px', height: 'auto' }}>{text}</Button>
                      )}
                    </td>
                  )
                }
                return (
                  <td key={c.id} style={style} {...keys}>
                    {c.actionId ? <Link as="button" onClick={press}>{text}</Link> : text}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── ResourceGrid ──────────────────────────────────────────────────────────────────────────────────

interface ResourceItem { id?: string; title?: string; subtitle?: string; statusLabel?: string; statusColor?: string; note?: string; noteColor?: string; recommended?: boolean; selected?: boolean; disabled?: boolean }

/** ResourceGrid (pick a room, a slot, a seat): selectable tiles; picking runs actionId with `_item`. */
export function ResourceGrid({ component, metadata: m }: CatalogueProps) {
  const controller = useController()
  const items = arr<ResourceItem>(m['items'])
  const columns = Number(m['columns'] ?? 0) || 0
  const [selected, setSelected] = useState<string | undefined>(() => items.find((it) => it.selected)?.id)
  useEffect(() => setSelected(items.find((it) => it.selected)?.id), [m['items']]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mv-tiles" role="radiogroup" style={{ gridTemplateColumns: columns > 0 ? `repeat(${columns}, minmax(0, 1fr))` : 'repeat(auto-fill, minmax(12rem, 1fr))', ...styleOf(component, BOX_STYLE) }}>
      {items.map((it, i) => {
        const sel = it.id === selected
        const pick = () => { if (it.disabled) return; setSelected(it.id); if (m['actionId']) void controller.runAction(String(m['actionId']), { _item: it.id }) }
        const statusTone = toneOf(it.statusColor)
        return (
          <div key={it.id ?? i} {...(it.disabled ? {} : activate(pick))} role="radio" aria-checked={sel} aria-disabled={it.disabled || undefined}
            className={'mv-tile' + (sel ? ' mv-selected' : '') + (it.recommended && !sel ? ' mv-recommended' : '') + (it.disabled ? '' : ' mv-clickable')}>
            {it.recommended && <span><Label variant="success">{str(m['recommendedLabel'] || tx('recommended'))}</Label></span>}
            <Text weight="semibold">{it.title}</Text>
            {it.subtitle && <Text size="small" className="mv-muted">{it.subtitle}</Text>}
            {it.statusLabel && <span><Label variant={statusTone === 'success' ? 'success' : statusTone === 'danger' ? 'danger' : statusTone === 'warning' ? 'attention' : statusTone === 'info' ? 'accent' : 'secondary'}>{it.statusLabel}</Label></span>}
            {it.note && <Text size="small" style={{ color: toneOf(it.noteColor) ? toneFg(toneOf(it.noteColor)!) : 'var(--fgColor-muted)' }}>● {it.note}</Text>}
          </div>
        )
      })}
    </div>
  )
}

// ── AddOnPicker / PaymentPicker ───────────────────────────────────────────────────────────────────

interface AddOn { id?: string; title?: string; description?: string; icon?: string; price?: number; unit?: string; includedLabel?: string; added?: boolean }

/** AddOnPicker: extras toggled on and off with a running total; a toggle runs actionId with {_item, _added, _total}. */
export function AddOnPicker({ component, metadata: m }: CatalogueProps) {
  const controller = useController()
  const items = arr<AddOn>(m['items'])
  const currency = str(m['currency'])
  const [added, setAdded] = useState<Set<string>>(() => new Set(items.filter((it) => it.added).map((it) => it.id ?? '')))
  const money = (n: number) => `${currency ? currency + ' ' : ''}${fmtAmount(n)}`
  const toggle = (it: AddOn) => {
    const { next, parameters } = toggleAddOn(items, added, it.id ?? '')
    setAdded(next)
    if (m['actionId']) void controller.runAction(String(m['actionId']), parameters)
  }
  return (
    <div style={{ display: 'grid', gap: 'var(--base-size-8)', ...styleOf(component, BOX_STYLE) }}>
      <Text weight="semibold" style={{ justifySelf: 'end' }} aria-live="polite">{m['totalLabel'] ? `${str(m['totalLabel'])}: ` : ''}{money(addOnTotal(items, added))}</Text>
      {items.map((it, i) => {
        const on = added.has(it.id ?? '')
        return (
          <div key={it.id ?? i} className={'mv-tile mv-row' + (on ? ' mv-selected' : '')}>
            {it.icon && !it.icon.includes(':') && <span aria-hidden style={{ fontSize: 20 }}>{it.icon}</span>}
            <span style={{ flex: 1, display: 'grid' }}>
              <Text weight="semibold">{it.title}</Text>
              {it.description && <Text size="small" className="mv-muted">{it.description}</Text>}
            </span>
            {it.includedLabel
              ? <Label variant="success">{it.includedLabel}</Label>
              : <>
                  <Text size="small">{money(it.price ?? 0)}{it.unit ? ` / ${it.unit}` : ''}</Text>
                  <Button size="small" variant={on ? 'primary' : 'default'} leadingVisual={on ? CheckIcon : PlusIcon} aria-pressed={on}
                    aria-label={on ? tx('removeNamed', { name: it.title ?? '' }) : tx('addNamed', { name: it.title ?? '' })} onClick={() => toggle(it)}>{on ? tx('added') : tx('add')}</Button>
                </>}
          </div>
        )
      })}
    </div>
  )
}

/** PaymentPicker: one method chosen (methodActionId with `_method`), then confirm (actionId with `_method`). */
export function PaymentPicker({ component, metadata: m }: CatalogueProps) {
  const controller = useController()
  const methods = arr<{ id?: string; label?: string }>(m['methods'])
  const [selected, setSelected] = useState<string | undefined>(() => initialPaymentMethod(m['selected'], methods))
  return (
    <div style={{ display: 'grid', gap: 'var(--base-size-12)', ...styleOf(component, BOX_STYLE) }}>
      <div className="mv-tiles" role="radiogroup" aria-label={tx('paymentMethod')} style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(9rem, 1fr))' }}>
        {methods.map((pm, i) => {
          const sel = pm.id === selected
          return (
            <div key={pm.id ?? i} aria-checked={sel} className={'mv-tile mv-clickable' + (sel ? ' mv-selected' : '')}
              {...activate(() => { setSelected(pm.id); if (m['methodActionId']) void controller.runAction(String(m['methodActionId']), { _method: pm.id }) })} role="radio">
              <Text weight={sel ? 'semibold' : 'normal'}>{pm.label}</Text>
            </div>
          )
        })}
      </div>
      {!!m['contextValue'] && (
        <div className="mv-row" style={{ justifyContent: 'space-between' }}>
          <Text className="mv-muted">{str(m['contextLabel'])}</Text>
          <Text weight="semibold" style={{ fontSize: 'var(--text-title-size-medium)' }}>{str(m['contextValue'])}</Text>
        </div>
      )}
      {!!m['confirmLabel'] && (
        <Button variant="primary" block disabled={!selected} onClick={() => m['actionId'] && void controller.runAction(String(m['actionId']), { _method: selected })}>{str(m['confirmLabel'])}</Button>
      )}
    </div>
  )
}

// ── Bpmn / Workflow / FormEditor (read-only here) ─────────────────────────────────────────────────

const KIND_TONE: Record<string, 'success' | 'danger' | 'warning' | 'info' | 'neutral'> = {
  start: 'success', end: 'danger', event: 'warning', gateway: 'warning', task: 'info', subprocess: 'info', other: 'neutral',
}

/** A parsed diagram drawn as SVG: nodes by kind (Primer tones), edges as polylines with arrows. */
export function DiagramView({ diagram, label, onPressNode }: { diagram: Diagram; label: string; onPressNode?: (id: string) => void }) {
  if (diagram.nodes.length === 0) return <Text className="mv-muted">Nothing to show.</Text>
  const pad = 16
  return (
    <div className="mv-box mv-chart" style={{ overflow: 'auto', padding: 'var(--base-size-8)' }}>
      <svg width={diagram.width + pad * 2} height={diagram.height + pad * 2} viewBox={`${-pad} ${-pad} ${diagram.width + pad * 2} ${diagram.height + pad * 2}`} role="img" aria-label={label}>
        <defs><marker id="mv-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--fgColor-muted)" /></marker></defs>
        {diagram.edges.map((e) => <polyline key={e.id} fill="none" stroke="var(--fgColor-muted)" strokeWidth={1.5} markerEnd="url(#mv-arrow)" points={e.points.map((p) => `${p.x},${p.y}`).join(' ')} />)}
        {diagram.nodes.map((n) => {
          const t = KIND_TONE[n.kind] ?? 'neutral'
          const fill = toneBg(t)
          const stroke = toneFg(t)
          const cx = n.x + n.w / 2, cy = n.y + n.h / 2
          const shape = n.kind === 'start' || n.kind === 'end' || n.kind === 'event'
            ? <circle cx={cx} cy={cy} r={Math.min(n.w, n.h) / 2} fill={fill} stroke={stroke} strokeWidth={n.kind === 'end' ? 3 : 1.5} />
            : n.kind === 'gateway'
              ? <polygon points={`${cx},${n.y} ${n.x + n.w},${cy} ${cx},${n.y + n.h} ${n.x},${cy}`} fill={fill} stroke={stroke} strokeWidth={1.5} />
              : <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={8} fill={n.color ? colorOf(n.color, fill) : fill} fillOpacity={n.color ? 0.25 : 1} stroke={stroke} strokeWidth={1.5} />
          const below = n.kind !== 'task' && n.kind !== 'subprocess' && n.kind !== 'other'
          return (
            <g key={n.id} {...(onPressNode ? { ...activate(() => onPressNode(n.id)), 'aria-label': n.label || n.id, style: { cursor: 'pointer' } } : {})}>
              {shape}
              {n.label && <text x={cx} y={below ? n.y + n.h + 14 : cy + 4} textAnchor="middle" style={{ fill: 'var(--fgColor-default)' }}>{n.label.length > 22 ? n.label.slice(0, 21) + '…' : n.label}</text>}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export function Bpmn({ component, metadata }: CatalogueProps) {
  return <div style={styleOf(component, BOX_STYLE)}><DiagramView diagram={parseBpmn(str(metadata['xml']))} label={tx('processDiagram')} /></div>
}
