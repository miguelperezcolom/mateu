import React, { useEffect, useId, useRef, useState } from 'react'
import { Button, IconButton, SegmentedControl, Text } from '@kit'
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, DashIcon, PlusIcon } from '@kit/icons'
import { nudged, pendingChanged, type PendingChange } from '@infra/ui/planningNudge.ts'
import { dropOf, isDrag, type Drag } from './planningDrop'
import { planningAxis, stacked, type PlanningWindow } from '@infra/ui/planningAxis.ts'
import {
  agenda, anchorOf, dayA11yLabel, dayInfo, dayOfMonth, dayParameters, drillOf, eventA11yLabel, eventsOn, initialView,
  isDayActionable, monthName, monthWeeks, parseIso, pastDaysOf, periodDates, periodTitle, rollingDaysOf, stripCellHeading,
  stripEntries, switcherViews, timeRange, todayIso, weekdayShort, yearMonths, dateLabel, WEEKDAY_HEADERS, WEEKDAY_INITIALS,
  type CalendarEventMeta, type CalendarMeta, type CalendarView,
} from '@rn/renderer/calendar'
import { DAY_MS, planningRows, todayDayNumber } from '@rn/renderer/timeline'
import { ganttScale, todayPercent } from './ganttScale'
import { ganttSelection } from '@rn/renderer/ganttSelection'
import type { GanttTask, PlanningBlock as WireBlock, PlanningResource as WireResource } from '@rn/api/metadata'

// the wire carries more than the RN types name (PlanningBlockDto.summary/icon, PlanningResourceDto.attributes)
type PlanningBlock = WireBlock & { summary?: string; icon?: string }
type PlanningResource = WireResource & { attributes?: string[] }
import { useController } from '@mr/render/ViewHost'
import { BOX_STYLE, styleOf } from '@mr/render/styleOf'
import type { CatalogueProps } from '../types'
import { activate, arr, colorOf, str, toneBg, toneFg, type Dict } from './common'
import { inkOn } from './ink'
import { tx } from '@mr/i18n/texts'

// ── Calendar ──────────────────────────────────────────────────────────────────────────────────────

/** The switcher's word for a view, from the chrome catalogue in the page's language. */
const calendarViewLabel = (v: CalendarView, m: CalendarMeta): string => {
  switch (v) {
    case 'month': return tx('calendarMonth')
    case 'week': return tx('calendarWeek')
    case 'day': return tx('calendarDay')
    case 'list': return tx('calendarList')
    case 'year': return tx('calendarYear')
    case 'rolling': return tx('calendarRolling', { count: rollingDaysOf(m) })
    case 'past': return tx('calendarPast', { count: pastDaysOf(m) })
  }
}

/**
 * Calendar: month (anchor = the wire's `month`), week, day, list, year (12 mini-months) and
 * rolling/past (n days from / up to the anchor, 7 columns from the first date) views — switched in
 * the browser when the server offers several (`views`); per-date labels/tones (`days`); a clickable
 * day runs `dayActionId` with `_date` (not in the year view), an event its `actionId` with
 * `_clickedEvent` (the RN core's rules). A drill-down (year day/month name, "+N more") follows the
 * core's `drillOf`: `viewActionId` → that action with `{ _view, _date }`, else a local switch that
 * also moves a local anchor (reset when the server's `month` changes).
 */
export function Calendar({ component, metadata }: CatalogueProps) {
  const controller = useController()
  const m = metadata as unknown as CalendarMeta
  const [view, setView] = useState<CalendarView>(() => initialView(m))
  useEffect(() => setView(initialView(m)), [metadata]) // eslint-disable-line react-hooks/exhaustive-deps
  const [localAnchor, setLocalAnchor] = useState<string | null>(null)
  useEffect(() => setLocalAnchor(null), [m.month])
  const anchor = (localAnchor && parseIso(localAnchor)) || anchorOf(m)
  const span = { rollingDays: m.rollingDays, pastDays: m.pastDays }
  const today = todayIso()
  const views = switcherViews(m)
  const dayActionable = isDayActionable(m)
  const pressDay = (date: string) => void controller.runAction(String(m.dayActionId), { ...dayParameters(date) })
  const pressEvent = (e: CalendarEventMeta) => e.actionId && void controller.runAction(e.actionId, { _clickedEvent: e })
  /** The drill-down's click handler, or undefined when there is nowhere to drill to (the element is then inert). */
  const drillFor = (target: 'day' | 'month', date: string): (() => void) | undefined => {
    const d = drillOf(m, target, date)
    if (!d) return undefined
    return d.kind === 'action'
      ? () => void controller.runAction(d.actionId, { ...d.parameters })
      : () => { setLocalAnchor(d.date); setView(d.view) }
  }

  const eventChip = (e: CalendarEventMeta, i: number) => {
    const color = colorOf(e.color, 'var(--borderColor-accent-emphasis)')
    const label = `${timeRange(e) ? timeRange(e) + ' ' : ''}${e.title ?? ''}`
    return e.actionId ? (
      <button key={i} type="button" className="mv-cal-ev mv-clickable" style={{ '--mv-ev': color } as React.CSSProperties} aria-label={eventA11yLabel(e)}
        onClick={(ev) => { ev.stopPropagation(); pressEvent(e) }}>{label}</button>
    ) : <div key={i} className="mv-cal-ev" style={{ '--mv-ev': color } as React.CSSProperties} title={label}>{label}</div>
  }
  const dayProps = (date: string, className: string) => dayActionable
    ? { ...activate(() => pressDay(date)), 'aria-label': dayA11yLabel(m, date), className: className + ' mv-clickable' }
    : { className, 'aria-label': dayA11yLabel(m, date) }
  const dayLabel = (date: string) => {
    const { label, tone } = dayInfo(m, date)
    return label ? <span className="mv-cal-label" style={{ color: tone ? toneFg(tone) : 'var(--fgColor-muted)' }}>{label}</span> : null
  }
  const dayCell = (date: string | null, i: number, tall = false) => {
    if (!date) return <div key={i} className="mv-cal-day mv-out" />
    const tone = dayInfo(m, date).tone
    return (
      <div key={date} {...dayProps(date, 'mv-cal-day')} style={{ minHeight: tall ? '16rem' : undefined, background: tone ? toneBg(tone) : undefined }}>
        <span className={'mv-cal-num' + (date === today ? ' mv-today' : '')}>{dayOfMonth(date)}</span>
        {dayLabel(date)}
        {eventsOn(m, date).map((e, i) => eventChip(e, i))}
      </div>
    )
  }
  /** A rolling/past cell: heading, label, up to 3 entries, then "+N more" (drills to the day when it can). */
  const stripCell = (date: string, first: boolean) => {
    const tone = dayInfo(m, date).tone
    const { shown, hidden } = stripEntries(m, date)
    const more = hidden.length ? tx('calendarMore', { count: hidden.length }) : ''
    const hiddenTitles = hidden.map((e) => e.title ?? '').join('\n')
    const openDay = hidden.length ? drillFor('day', date) : undefined
    return (
      <div key={date} {...dayProps(date, 'mv-cal-day mv-cal-strip-day')} style={{ background: tone ? toneBg(tone) : undefined }}>
        <span className={'mv-cal-strip-head' + (date === today ? ' mv-today' : '')}>{stripCellHeading(date, first)}</span>
        {dayLabel(date)}
        {shown.map((e, i) => eventChip(e, i))}
        {hidden.length > 0 && (openDay ? (
          <button type="button" className="mv-cal-more mv-clickable" title={hiddenTitles} aria-label={`${more}: ${hidden.map((e) => e.title ?? '').join(', ')}`}
            onClick={(ev) => { ev.stopPropagation(); openDay() }}>{more}</button>
        ) : <span className="mv-cal-more" title={hiddenTitles}>{more}</span>)}
      </div>
    )
  }
  const miniMonth = (first: string) => {
    const name = monthName(first)
    const openMonth = drillFor('month', first)
    return (
      <div key={first} className="mv-cal-mini">
        {openMonth
          ? <button type="button" className="mv-cal-mini-name mv-clickable" onClick={openMonth}>{name}</button>
          : <div className="mv-cal-mini-name">{name}</div>}
        <div className="mv-cal-mini-grid" role="grid" aria-label={name}>
          {WEEKDAY_INITIALS.map((d, i) => <div key={`w${i}`} className="mv-cal-mini-wd" role="columnheader" aria-hidden>{d}</div>)}
          {monthWeeks(parseIso(first)!).flat().map((date, i) => {
            if (!date) return <div key={i} />
            const tone = dayInfo(m, date).tone
            const busy = eventsOn(m, date).length > 0
            const cls = 'mv-cal-mini-day' + (busy ? ' mv-busy' : '') + (date === today ? ' mv-today' : '')
            const style = { background: tone && date !== today ? toneBg(tone) : undefined }
            const label = dayA11yLabel(m, date)
            const open = drillFor('day', date)
            return open
              ? <button key={date} type="button" className={cls + ' mv-clickable'} style={style} title={label} aria-label={label} onClick={open}>{dayOfMonth(date)}</button>
              : <div key={date} className={cls} style={style} title={label} aria-label={label}>{dayOfMonth(date)}</div>
          })}
        </div>
      </div>
    )
  }

  let body: React.ReactNode
  if (view === 'list') {
    const groups = agenda(m, anchor)
    body = groups.length === 0 ? <Text className="mv-muted">{tx('noEvents')}</Text> : (
      <div className="mv-agenda">
        {groups.map((g) => (
          <div key={g.date}>
            <Text as="div" weight="semibold" size="small" style={{ marginBottom: 'var(--base-size-4)' }}>{dateLabel(g.date)}</Text>
            <div style={{ display: 'grid', gap: 4 }}>{g.events.map((e, i) => eventChip(e, i))}</div>
          </div>
        ))}
      </div>
    )
  } else if (view === 'month') {
    body = (
      <div className="mv-cal-grid" role="grid">
        {WEEKDAY_HEADERS.map((d) => <div key={d} className="mv-cal-wd" role="columnheader">{d}</div>)}
        {monthWeeks(anchor).flat().map((d, i) => dayCell(d, i))}
      </div>
    )
  } else if (view === 'year') {
    body = <div className="mv-cal-year">{yearMonths(anchor).map(miniMonth)}</div>
  } else if (view === 'rolling' || view === 'past') {
    const dates = periodDates(view, anchor, span)
    body = <div className="mv-cal-grid">{dates.map((d, i) => stripCell(d, i === 0))}</div>
  } else {
    const dates = periodDates(view, anchor)
    body = (
      <div className="mv-cal-grid" style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))` }}>
        {dates.map((d) => <div key={`h${d}`} className="mv-cal-wd">{weekdayShort(d)} {dayOfMonth(d)}</div>)}
        {dates.map((d, i) => dayCell(d, i, true))}
      </div>
    )
  }
  return (
    <div style={styleOf(component, BOX_STYLE)}>
      <div className="mv-cal-head">
        <Text as="h3" weight="semibold" style={{ margin: 0, fontSize: 'var(--text-title-size-small)' }}>{periodTitle(view, anchor, span)}</Text>
        {views.length > 1 && (
          <SegmentedControl aria-label={tx('calendarView')} size="small" onChange={(i) => setView(views[i])}>
            {views.map((v) => <SegmentedControl.Button key={v} selected={v === view}>{calendarViewLabel(v, m)}</SegmentedControl.Button>)}
          </SegmentedControl>
        )}
      </div>
      {body}
    </div>
  )
}

// ── Gantt ─────────────────────────────────────────────────────────────────────────────────────────

/** Gantt: the whole range fits the width (ganttScale — months, years or decades); a bar runs onTaskSelectionActionId. */
export function Gantt({ component, metadata }: CatalogueProps) {
  const controller = useController()
  const selectAction = metadata['onTaskSelectionActionId'] as string | undefined
  const scale = ganttScale(arr<GanttTask>(metadata['tasks']))
  if (!scale) return <Text className="mv-muted">No tasks.</Text>
  const { tasks, ticks, bars, minDay, totalDays } = scale
  const today = todayPercent(todayDayNumber(), minDay, totalDays)
  const select = (t: GanttTask) => {
    const s = ganttSelection(selectAction, t.id)
    if (s) void controller.runAction(s.actionId, s.parameters)
  }
  return (
    <div className="mv-tl mv-box" style={styleOf(component, BOX_STYLE)}>
      <div className="mv-tl-labels">
        <div className="mv-tl-head" />
        {tasks.map((t, i) => <div key={t.id ?? i} className="mv-tl-label" title={t.title}>{t.title ?? t.id}</div>)}
      </div>
      <div className="mv-tl-scroll">
        <div style={{ width: '100%', minWidth: 320, position: 'relative' }}>
          <div className="mv-tl-head">
            {ticks.map((tk, i) => <span key={i} className="mv-tl-tick" style={{ left: `${tk.left}%` }}>{tk.label}</span>)}
          </div>
          {ticks.map((tk, i) => <div key={`g${i}`} className="mv-tl-grid" style={{ left: `${tk.left}%` }} aria-hidden />)}
          {bars.map(({ task: t, left, width, progress }, i) => (
            <div key={t.id ?? i} className="mv-tl-lane">
              <button type="button" className={'mv-tl-bar' + (selectAction ? ' mv-clickable' : '')} disabled={!selectAction}
                style={{ left: `${left}%`, width: `${width}%`, minWidth: 4, padding: 0, background: colorOf(t.color, 'var(--bgColor-accent-emphasis)'), cursor: selectAction ? 'pointer' : 'default' }}
                title={`${t.title ?? ''}: ${t.start} → ${t.end}, ${progress}%`} aria-label={`${t.title ?? ''}, ${t.start} to ${t.end}, ${progress}% done`}
                onClick={() => select(t)}>
                <span className="mv-tl-progress" style={{ width: `${progress}%` }} />
              </button>
            </div>
          ))}
          {today != null && <div className="mv-tl-today" style={{ left: `${today}%` }} aria-hidden />}
        </div>
      </div>
    </div>
  )
}

// ── Planning board ────────────────────────────────────────────────────────────────────────────────

const DAY_W = 36
/** The height of one line of blocks in a lane. */
const LANE = 32

/**
 * PlanningBoard (resources × days, the tape chart): a block clicked runs selectActionId
 * (`_blockId`), double-clicked openActionId; dragged runs moveActionId, its right edge
 * resizeActionId, a drag across empty days rangeSelectActionId — all with
 * {_blockId?, _resourceId, _start, _end}, like the web and RN boards. Without dragging (WCAG 2.1.1,
 * 2.5.7) the focused block's arrow keys, or the buttons under the board, prepare the same change
 * (planningNudge.ts, the web board's own rule) and Enter / Apply sends it.
 */
export function PlanningBoard({ component, metadata }: CatalogueProps) {
  const controller = useController()
  const resources = arr<PlanningResource>(metadata['resources'])
  const blocks = arr<PlanningBlock>(metadata['blocks'])
  const attrCols = arr<string>(metadata['attributeColumns']).map(str)
  // the columns are the web board's own (planningAxis.ts): days, or slots of the hours of a day
  const axis = planningAxis(metadata as PlanningWindow, blocks)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingChange | null>(null)
  const keysId = useId()
  const dragRef = useRef<Drag | null>(null)
  dragRef.current = drag
  const moved = useRef(false)
  if (resources.length === 0 || !axis) return <Text className="mv-muted">No planning data.</Text>
  const W = axis.byHours ? 32 : DAY_W
  const count = axis.count
  const board = { count, dayWidth: W, startAt: axis.startAt, endAt: axis.endAt }
  const rows = planningRows(resources)
  const now = axis.now(new Date())
  const todayDay = todayDayNumber()
  const days = axis.days.map((d) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())))
  const locale = document.documentElement.lang || undefined
  /** What each block of a resource takes: its columns, and the line it goes in so that none hides another. */
  const lanes = new Map(resources.map((resource) => {
    const own = blocks.filter((b) => b.resourceId === resource.id && b.start && b.end)
      .map((block) => ({ block, start: axis.startOf(block.start!), end: Math.max(axis.endOf(block.end!), axis.startOf(block.start!)) - 0 }))
      .filter((b) => b.end + 1 > 0 && b.start < count)
    const { line, lines } = stacked(own)
    return [resource.id ?? '', { blocks: own.map((b, i) => ({ ...b, line: line[i] })), height: lines * LANE }]
  }))
  const act = (id: unknown, params: Dict) => typeof id === 'string' && id && void controller.runAction(id, params)

  const begin = (e: React.PointerEvent, d: Drag) => {
    if (e.button > 0) return
    moved.current = false
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    setDrag(d)
  }
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    const dx = e.clientX - d.x0
    if (isDrag(d.mode, dx, e.clientY - d.y0)) moved.current = true
    // the lane under the pointer, wherever in it: an empty day or a block
    const lane = document.elementsFromPoint(e.clientX, e.clientY).find((el) => (el as HTMLElement).dataset?.resource) as HTMLElement | undefined
    setDrag({ ...d, dx, target: lane?.dataset.resource ?? d.target })
  }
  const end = () => {
    const d = dragRef.current
    setDrag(null)
    const drop = d && moved.current ? dropOf(d, board) : null
    if (drop) act(metadata[drop.action], drop.params)
  }
  const canMove = !!metadata['moveActionId'], canResize = !!metadata['resizeActionId'], canRange = !!metadata['rangeSelectActionId']

  // ── without dragging ──
  const daysOf = (block: PlanningBlock) => ({ startIdx: axis.startOf(block.start ?? ''), endIdx: axis.endOf(block.end ?? block.start ?? '') })
  const nudge = (id: string, n: { days?: number; rows?: number; length?: number }) => {
    const block = blocks.find((b) => b.id === id)
    if (!block || (n.length ? !canResize : !canMove)) return
    const mode = n.length ? 'resize' as const : 'move' as const
    const { startIdx, endIdx } = daysOf(block)
    const resourceId = String(block.resourceId ?? '')
    const base: PendingChange = pending?.blockId === id && pending.mode === mode ? pending
      : { blockId: id, mode, resourceId, startIdx, endIdx, originResourceId: resourceId, originStartIdx: startIdx, originEndIdx: endIdx }
    setPending(nudged(base, n, resources.map((r) => String(r.id ?? '')), count))
  }
  const change = pendingChanged(pending) ? pending : null
  const apply = (): boolean => {
    setPending(null)
    if (!change) return false
    act(metadata[change.mode === 'resize' ? 'resizeActionId' : 'moveActionId'], { _blockId: change.blockId, _resourceId: change.resourceId, _start: axis.startAt(change.startIdx), _end: axis.endAt(change.endIdx) })
    return true
  }
  const onBlockKey = (e: React.KeyboardEvent, id: string) => {
    const arrow = ({ ArrowLeft: { days: -1 }, ArrowRight: { days: 1 }, ArrowUp: { rows: -1 }, ArrowDown: { rows: 1 } } as Record<string, { days?: number; rows?: number }>)[e.key]
    if (arrow && (canMove || canResize)) {
      e.preventDefault()
      nudge(id, e.shiftKey && arrow.days ? { length: arrow.days } : arrow)
    } else if (e.key === 'Escape' && (pending || drag)) {
      e.preventDefault(); e.stopPropagation()
      setPending(null); setDrag(null)
    } else if (e.key === 'Enter' || e.key === ' ') {
      // the press of a button follows Enter: a pending change takes it instead of selecting the block
      moved.current = false
      if (change?.blockId === id) { e.preventDefault(); apply() }
    }
  }
  const toolId = pending?.blockId ?? active
  const toolBlock = canMove || canResize ? blocks.find((b) => b.id === toolId) : undefined
  const tool = (key: Parameters<typeof tx>[0], icon: React.ElementType, n: { days?: number; rows?: number; length?: number }) =>
    <IconButton key={key} size="small" icon={icon} aria-label={tx(key)} onClick={() => nudge(String(toolId), n)} />

  return (
    <div style={{ minWidth: 0, ...styleOf(component, BOX_STYLE) }}>
    {(canMove || canResize) && <span id={keysId} className="sr-only">{tx('planningKeys')}</span>}
    <div className="mv-tl mv-box" onPointerMove={onMove} onPointerUp={end} onPointerCancel={() => setDrag(null)}>
      <div className="mv-tl-labels" style={{ display: 'grid', gridTemplateColumns: `repeat(${1 + attrCols.length}, auto)` }}>
        <div className="mv-tl-head" style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'subgrid' }}>
          <span />{attrCols.map((c) => <span key={c} style={{ padding: '6px 8px' }}>{c}</span>)}
        </div>
        {rows.map((row, i) => row.kind === 'group'
          ? <div key={i} className="mv-tl-group" style={{ gridColumn: '1 / -1' }}>{row.label}</div>
          : <React.Fragment key={i}>
              <div className="mv-tl-label" style={{ height: lanes.get(row.resource.id ?? '')?.height }}>{row.resource.label ?? row.resource.id}</div>
              {attrCols.map((_, ci) => <div key={ci} className="mv-tl-label mv-muted" style={{ height: lanes.get(row.resource.id ?? '')?.height }}>{str(((row.resource as PlanningResource).attributes ?? [])[ci])}</div>)}
            </React.Fragment>)}
      </div>
      <div className="mv-tl-scroll">
        <div style={{ width: count * W, position: 'relative' }}>
          <div className="mv-tl-head">
            {axis.byHours
              ? days.flatMap((d, day) => axis.hours.reduce<{ at: number; cells: React.ReactNode[] }>((row, hour) => {
                  const left = (day * axis.perDay + row.at) * W
                  row.cells.push(
                    <div key={`${day}-${hour.minutes}`} className="mv-tl-day mv-tl-hour" style={{ left, width: hour.span * W }}>
                      {axis.days.length > 1 ? <>{d.getUTCDate()}<br /></> : null}
                      {`${String(Math.floor(hour.minutes / 60)).padStart(2, '0')}:${String(hour.minutes % 60).padStart(2, '0')}`}
                    </div>,
                  )
                  row.at += hour.span
                  return row
                }, { at: 0, cells: [] }).cells)
              : days.map((d, i) => {
                  const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6
                  const today = d.getTime() / DAY_MS === todayDay
                  return (
                    <div key={i} className={'mv-tl-day' + (weekend ? ' mv-tl-weekend' : '')} style={{ left: i * W, width: W, fontWeight: today ? 600 : undefined, color: today ? 'var(--fgColor-accent)' : undefined }}>
                      {'SMTWTFS'[d.getUTCDay()]}<br />{d.getUTCDate()}
                    </div>
                  )
                })}
          </div>
          {rows.map((row, i) => {
            if (row.kind === 'group') return <div key={i} className="mv-tl-lane mv-group" />
            const rid = row.resource.id ?? ''
            const hovered = drag?.mode === 'move' && drag.target === rid
            const lane = lanes.get(rid)
            return (
              <div key={i} className="mv-tl-lane" data-resource={rid} style={{ height: lane?.height, background: hovered ? 'var(--bgColor-accent-muted)' : undefined }}
                onPointerDown={canRange ? (e) => {
                  if (e.target !== e.currentTarget) return
                  const x = e.clientX - (e.currentTarget as HTMLElement).getBoundingClientRect().left
                  const idx = Math.floor(x / W)
                  begin(e, { mode: 'range', resourceId: rid, x0: e.clientX, y0: e.clientY, startIdx: idx, endIdx: idx, dx: 0 })
                } : undefined}>
                {!axis.byHours && days.map((d, di) => (d.getUTCDay() === 0 || d.getUTCDay() === 6) && <div key={di} className="mv-tl-weekend" style={{ position: 'absolute', top: 0, bottom: 0, left: di * W, width: W, pointerEvents: 'none' }} />)}
                {drag?.mode === 'range' && drag.resourceId === rid && (() => {
                  const b = Math.max(0, Math.min(count - 1, drag.startIdx + Math.round(drag.dx / W)))
                  const lo = Math.min(drag.startIdx, b), hi = Math.max(drag.startIdx, b)
                  return <div style={{ position: 'absolute', top: 4, bottom: 4, left: lo * W, width: (hi - lo + 1) * W, background: 'var(--bgColor-accent-muted)', border: 'var(--borderWidth-thin) dashed var(--borderColor-accent-emphasis)', borderRadius: 4, pointerEvents: 'none' }} />
                })()}
                {change?.resourceId === rid && <div aria-hidden style={{ position: 'absolute', top: 4, bottom: 4, left: change.startIdx * W, width: (change.endIdx - change.startIdx + 1) * W, background: 'var(--bgColor-accent-muted)', border: 'var(--borderWidth-thin) dashed var(--borderColor-accent-emphasis)', borderRadius: 4, pointerEvents: 'none' }} />}
                {(lane?.blocks ?? []).map(({ block, start, end: last, line }) => {
                  const startIdx = start
                  const endIdx = last
                  const left = Math.max(0, start) * W
                  const width = Math.max(4, (Math.min(count, last + 1) - Math.max(0, start)) * W)
                  const mine = !!drag && drag.mode !== 'range' && drag.blockId === block.id
                  const shift = mine ? Math.round((drag!.dx) / W) * W : 0
                  const l = mine && drag!.mode === 'move' ? left + shift : left
                  const w = mine && drag!.mode === 'resize' ? Math.max(W, width + shift) : width
                  return (
                    <button key={block.id} type="button" className="mv-tl-bar mv-clickable"
                      style={{ left: l, top: line * LANE + 4, width: w, background: colorOf(block.color ?? block.status, 'var(--bgColor-accent-emphasis)'), color: inkOn(block.color ?? block.status), opacity: mine ? 0.75 : 1, touchAction: 'none', cursor: canMove ? 'grab' : 'pointer' }}
                      title={[block.label, block.summary, `${axis.text(block.start!, locale)} → ${axis.text(block.end!, locale)}`].filter(Boolean).join('\n')}
                      aria-label={`${block.label ?? block.id}, ${axis.text(block.start!, locale)} – ${axis.text(block.end!, locale)}`}
                      onPointerDown={canMove ? (e) => { e.stopPropagation(); begin(e, { mode: 'move', blockId: block.id, resourceId: rid, target: rid, x0: e.clientX, y0: e.clientY, startIdx, endIdx, dx: 0 }) } : undefined}
                      aria-describedby={canMove || canResize ? keysId : undefined}
                      onFocus={() => { setActive(block.id ?? null); if (pending && pending.blockId !== block.id) setPending(null) }}
                      onKeyDown={(e) => onBlockKey(e, String(block.id))}
                      onClick={() => { if (!moved.current) act(metadata['selectActionId'], { _blockId: block.id }) }}
                      onDoubleClick={() => act(metadata['openActionId'], { _blockId: block.id })}>
                      {block.icon && !block.icon.includes(':') ? block.icon + ' ' : ''}{block.label}
                      {canResize && (
                        <span aria-hidden style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 6, cursor: 'ew-resize' }}
                          onPointerDown={(e) => { e.stopPropagation(); begin(e, { mode: 'resize', blockId: block.id, resourceId: rid, x0: e.clientX, y0: e.clientY, startIdx, endIdx, dx: 0 }) }} />
                      )}
                    </button>
                  )
                })}
                {now !== undefined && <div className="mv-tl-today" style={{ left: now * W }} aria-hidden />}
              </div>
            )
          })}
        </div>
      </div>
    </div>
    {/* under the board: showing it moves nothing under the pointer that focused the block */}
    {toolBlock && (
      <div role="toolbar" aria-label={str(toolBlock.label ?? toolBlock.id)} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--base-size-4)', paddingTop: 'var(--base-size-8)' }}>
        {canMove && [tool('planningEarlier', ArrowLeftIcon, { days: -1 }), tool('planningLater', ArrowRightIcon, { days: 1 }), tool('planningRowUp', ArrowUpIcon, { rows: -1 }), tool('planningRowDown', ArrowDownIcon, { rows: 1 })]}
        {canResize && [tool('planningShorter', DashIcon, { length: -1 }), tool('planningLonger', PlusIcon, { length: 1 })]}
        <span aria-live="polite" className="mv-muted" style={{ marginInline: 'var(--base-size-4)' }}>
          {change && tx('planningPending', { block: str(toolBlock.label ?? change.blockId), resource: str(resources.find((r) => r.id === change.resourceId)?.label ?? change.resourceId), start: axis.text(axis.startAt(change.startIdx), locale), end: axis.text(axis.endAt(change.endIdx), locale) })}
        </span>
        {change && <><Button size="small" variant="primary" onClick={apply}>{tx('apply')}</Button><Button size="small" onClick={() => setPending(null)}>{tx('cancel')}</Button></>}
      </div>
    )}
    </div>
  )
}

