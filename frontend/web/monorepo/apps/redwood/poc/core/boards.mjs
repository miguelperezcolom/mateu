import { mateuBundleResolver } from '../vendor/bundleResolver.mjs'
import { appDensity } from '../density.mjs'
import { ojIconOrGenericOf } from './shellNav.mjs'
import { dataProviderFactory } from './content.mjs'
import { moneyNumberText, temporalText } from '../i18n.mjs'
// Part of the Redwood core (reduceContexts.mjs re-exports every piece): planning board, gantt, row tones and listing aggregates/groups.

// ── PlanningBoard (Room Diary) on oj-gantt ────────────────────────────────────────────────────
//
// oj-gantt is JET's tape chart: rows with tasks, drag to move (dnd.move) and edges to resize
// (task-defaults.resizable), its own tooltip (shortDesc). Mateu sends the blocks with an
// INCLUSIVE end (the last night); the gantt paints [start, end) in time, so the end is painted
// as the following day and returned by subtracting one.

export const DAY_MS = 86400000
export const isoDay = (d) => {
  const pad = (n) => String(n).padStart(2, '0')
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate())
}
export const plusDays = (iso, n) => isoDay(new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY_MS))

/** A wire date as a calendar day (YYYY-MM-DD), or null. A date-time keeps its date part (the
 *  boards are day-based); anything unparseable is null, so it never reaches the gantt as NaN. */
export function dayOf(v) {
  if (v == null || v === '') return null
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v))
  return m && !isNaN(Date.parse(m[1] + 'T00:00:00Z')) ? m[1] : null
}

/** A block's / task's days with the degenerate inputs settled: a missing or unparseable date →
 *  null (the item is not drawn), an end BEFORE the start → a single day at the start (the same
 *  rule as the web and native renderers). So no bar can ever have a negative length. */
export function daySpanOf(start, end) {
  const s = dayOf(start)
  const e = dayOf(end)
  if (!s || !e) return null
  return { start: s, end: e < s ? s : e }
}

/** The id prefix of a resource GROUP's header row (no resource: nothing is dropped onto it). */
export const GROUP_ROW_PREFIX = '__mateuGroup:'
/** Today's line on a gantt (Redwood's danger ink, as the web's marker). */
export const WEEKEND_INK = 'rgba(22, 21, 19, 0.07)' // design-token-ok: same DVT style object as TODAY_INK
export const TODAY_INK = '#c74634' // design-token-ok: oj-gantt referenceObjects svgStyle is a DVT style object painted onto SVG, not a CSS cascade — a var() is not resolved there

/**
 * What the tape chart's WITHOUT-DRAGGING tool row needs (planning.mjs installPlanningTools; WCAG 2.1.1
 * Keyboard, 2.5.7 Dragging Movements — the web's mateu-planning-board tool row): the window (first
 * day + length), the movable rows (no group headers), each block as day indexes (inclusive end, as
 * the wire sends it) and the gantt's row → tasks layout (a click's getContextByNode resolves to it).
 * '' when the board neither moves nor resizes.
 */
export function planningToolsModelOf(m, rows, from, to) {
  if (!m.moveActionId && !m.resizeActionId) return ''
  const idx = (iso) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY_MS)
  const labels = new Map(rows.filter((r) => !r.isGroup).map((r) => [r.id, r.label]))
  const blocks = (m.blocks || []).map((b) => {
    const span = b && b.id != null && daySpanOf(b.start, b.end)
    return span && labels.has(b.resourceId)
      ? { id: String(b.id), label: b.label || String(b.id), resourceId: b.resourceId, startIdx: idx(span.start), endIdx: idx(span.end) }
      : null
  }).filter(Boolean)
  return JSON.stringify({
    move: m.moveActionId || '', resize: m.resizeActionId || '', from, days: idx(to) + 1,
    rows: rows.filter((r) => !r.isGroup).map((r) => ({ id: r.id, label: r.label })),
    rowTasks: rows.map((r) => (r.tasks || []).map((t) => String(t.id))),
    blocks,
  })
}

/** How long a window still reads by the day: longer ones are not shaded (nothing but thin stripes). */
const SHADED_DAYS = 62
/** The Saturdays and Sundays from `from` to `to` (inclusive) as oj-gantt areas. */
export function weekendAreasOf(from, to) {
  if (plusDays(from, SHADED_DAYS) < to) return []
  const areas = []
  for (let day = from; day <= to; day = plusDays(day, 1)) {
    const weekday = new Date(day + 'T12:00:00Z').getUTCDay()
    if (weekday === 0 || weekday === 6) areas.push({ type: 'area', start: day + 'T00:00:00', end: plusDays(day, 1) + 'T00:00:00', svgStyle: { fill: WEEKEND_INK } })
  }
  return areas
}

/** The longest window a dense board shows without scrolling: a month. */
const DENSE_WHOLE_DAYS = 31
/** The day of the month alone (an oj-gantt axis converter). */
const DAY_NUMBER = { format: (value) => String(new Date(value).getDate()) }

/** A wire date-time as the gantt takes it (local, to the second). */
const instantOf = (value) => (String(value).length === 16 ? value + ':00' : String(value))
const localDateTime = (date) => isoLocalDay(date) + 'T' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0')
const isoLocalDay = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')

/**
 * A board BY HOURS (`slotMinutes`): the same oj-gantt, whose own time scale reads hours. Blocks keep
 * their times; those of one resource at the same time are stacked by the gantt. No range drag and no
 * nudge tool row here (both count in days).
 */
function hourlyPlanningAtomOf(m, id) {
  const blocks = (m.blocks || []).filter((b) => b && b.start && b.end)
  const axis = mateuBundleResolver.planningAxis(m, blocks)
  const from = axis ? axis.startAt(0) : ''
  const base = planningAtomOf({ ...m, slotMinutes: null, blocks: [], from: from.slice(0, 10), to: axis ? axis.endAt(axis.count - 1).slice(0, 10) : '' }, id)
  if (!axis) return base
  const byId = new Map(blocks.map((b) => [b.id, b]))
  const filled = planningAtomOf({ ...m, slotMinutes: null, from: base.startDay, to: plusDays(base.endDay, -1) }, id)
  const rows = filled.rows.map((row) => ({
    ...row,
    tasks: row.tasks.map((task) => {
      const b = byId.get(task.id)
      return { ...task, start: instantOf(b.start), end: instantOf(b.end), shortDesc: b.summary || ((b.label || '') + ' · ' + axis.text(b.start) + ' → ' + axis.text(b.end)) }
    }),
  }))
  const start = instantOf(from)
  const end = instantOf(axis.endAt(axis.count - 1))
  return {
    ...filled,
    byHours: true,
    slotMinutes: Number(m.slotMinutes),
    rows,
    // blocks at the same time go one under another: their row is that much taller
    ganttStyle: { height: ganttHeightOf(rows.reduce((n, r) => n + lanesOf(r.tasks), 0)) },
    rowsProvider: dataProviderFactory ? dataProviderFactory(rows) : null,
    referenceObjects: [],
    start,
    end,
    viewportStart: undefined,
    viewportEnd: undefined,
    majorScale: 'days',
    minorScale: 'hours',
    minorConverter: undefined,
    rangeSelectActionId: '',
    rangeAction: '',
    toolsModel: '',
  }
}

/** As tall as its rows (a fixed 34rem left a large empty area under a short plan). */
const ganttHeightOf = (lanes, laneHeight = 48) => Math.max(192, 104 + lanes * laneHeight) + 'px'

/** How many blocks of a row run at the same time, at most (at least the row itself). */
function lanesOf(tasks) {
  const ends = []
  for (const t of [...(tasks || [])].sort((a, b) => (a.start < b.start ? -1 : 1))) {
    const free = ends.findIndex((end) => end <= t.start)
    if (free < 0) ends.push(t.end)
    else ends[free] = t.end
  }
  return Math.max(1, ends.length)
}

/** The width of the column of row names where the screen is narrow: left to itself oj-gantt keeps
 *  some 60px there, and «Van 1» and «Van 2» both read «Va…». */
const rowAxisWidthOf = (rows) => (globalThis.matchMedia?.('(max-width: 599px)').matches
  ? Math.min(200, Math.max(88, 34 + 9 * Math.max(0, ...rows.map((r) => String(r.label || '').length)))) + 'px'
  : null)

export function planningAtomOf(m, id) {
  if (Number(m.slotMinutes) > 0) return hourlyPlanningAtomOf(m, id)
  const dense = appDensity() === 'dense'
  const columns = m.attributeColumns || []
  const blocks = (m.blocks || []).map((b) => {
    const span = b && daySpanOf(b.start, b.end)
    return span ? { ...b, start: span.start, end: span.end } : null
  }).filter(Boolean)
  const days = blocks.flatMap((b) => [b.start, b.end]).sort()
  let from = dayOf(m.from) || days[0] || isoDay(new Date())
  let to = dayOf(m.to) || days[days.length - 1] || from
  // an inverted window (from after to) is read as the same days the other way round: the time
  // axis of oj-gantt must end after it starts
  if (to < from) [from, to] = [to, from]
  const whole = dense && plusDays(from, DENSE_WHOLE_DAYS) > to
  const resourceRows = (m.resources || []).map((r) => {
    const attrs = columns.map((c, k) => ({ label: c, value: (r.attributes || [])[k] || '' }))
    return {
      id: r.id,
      // the row label carries the attributes: oj-gantt's row axis only paints text
      label: [r.label].concat(attrs.map((a) => a.value).filter(Boolean)).join(' · '),
      group: r.group || '',
      iconClass: r.icon ? ojIconOrGenericOf(r.icon) : '',
      tasks: blocks.filter((b) => b.resourceId === r.id).map((b) => ({
        id: b.id,
        start: b.start + 'T00:00:00',
        end: plusDays(b.end, 1) + 'T00:00:00',
        label: (b.icon ? '★ ' : '') + (b.label || ''),
        shortDesc: b.summary || ((b.label || '') + ' · ' + b.start + ' → ' + b.end + (b.status ? ' · ' + b.status : '')),
        svgStyle: b.color ? { fill: b.color, stroke: b.color } : undefined,
        // inside the bar or nothing: outside, white text on the background is unreadable (and the full
        // summary is still in the tooltip)
        labelPosition: ['innerCenter', 'innerStart', 'none'],
        labelStyle: { fill: '#ffffff' }, // design-token-ok: oj-gantt labelStyle is a DVT style object painted onto SVG text, not a CSS cascade — a var() is not resolved there
      })),
    }
  })
  // resource GROUPS (Fleet / Storage…): a header row before each group's first resource, as the
  // web's swimlane band (they were not shown). Its id is no resource's: nothing moves onto it.
  const rows = []
  let lastGroup = ''
  for (const row of resourceRows) {
    if (row.group && row.group !== lastGroup) {
      rows.push({ id: GROUP_ROW_PREFIX + row.group, label: row.group, group: row.group, iconClass: '', tasks: [], isGroup: true,
        labelStyle: { fontWeight: 'bold' } })
    }
    lastGroup = row.group
    rows.push(row)
  }
  rows.forEach((row, i) => { row._rowNumber = i })
  // today, as the web marks it (a line across the chart), when it falls in the window
  const today = isoDay(new Date(Date.now() - new Date().getTimezoneOffset() * 60000))
  const inWindow = today >= from && today <= to
  return {
    isPlanning: true,
    // weekends shaded under the blocks while the axis shows days; today over them
    referenceObjects: weekendAreasOf(from, to).concat(inWindow ? [// an area, not a line: oj-gantt draws lines over the blocks, across the guests' names
      { type: 'area', start: today + 'T12:00:00', end: today + 'T12:01:00', svgStyle: { fill: TODAY_INK, stroke: TODAY_INK, strokeWidth: '2px' }, shortDesc: 'Today' }] : []),
    ganttStyle: { height: ganttHeightOf(rows.length, dense ? 25 : 48) },
    rowAxisWidth: rowAxisWidthOf(rows),
    taskHeight: dense ? 17 : undefined,
    planningId: id || 'planning',
    attributeColumns: columns,
    start: from + 'T00:00:00',
    end: plusDays(to, 1) + 'T00:00:00',
    rows,
    rowsProvider: dataProviderFactory ? dataProviderFactory(rows) : null,
    movable: !!m.moveActionId,
    resizable: !!m.resizeActionId,
    moveActionId: m.moveActionId || '',
    resizeActionId: m.resizeActionId || '',
    openActionId: m.openActionId || '',
    selectActionId: m.selectActionId || '',
    rangeSelectActionId: m.rangeSelectActionId || '',
    // for range selection (poc/planning.mjs reads these data-* off the oj-gantt)
    rangeAction: m.rangeSelectActionId || '',
    startDay: from,
    endDay: plusDays(to, 1),
    rowIds: rows.map((r) => (r.isGroup ? '' : r.id)).join('\u001f'),
    // ONE header row, the days (the web's board has no other: a weeks band read as a stray row);
    // no majorScale = oj-gantt draws no major axis
    // …but a dense board says the month once, over days that are only a number: a month of them fits
    majorScale: dense ? 'months' : undefined,
    // left alone, oj-gantt shows some 23 days and scrolls: a month is shown whole
    viewportStart: whole ? from + 'T00:00:00' : undefined,
    viewportEnd: whole ? plusDays(to, 1) + 'T00:00:00' : undefined,
    minorConverter: dense ? DAY_NUMBER : undefined,
    minorScale: 'days',
    rowLabels: rows.map((r) => r.label).join('\u001f'),
    dndMove: m.moveActionId ? 'enabled' : 'disabled',
    taskResizable: m.resizeActionId ? 'enabled' : 'disabled',
    toolsModel: planningToolsModelOf(m, rows, from, to),
  }
}

/** A task GANTT (Gantt: title, start, end, progress, color) on the same oj-gantt as the tape
 *  chart: one row per task with its bar, progress as JET's progress fill, and the clicked task
 *  → onTaskSelectionActionId with _clickedTaskId (the web renderer's contract). */
export function ganttAtomOf(m, id) {
  // a task without both dates has no bar: it is left out (with its row), like the other renderers
  const tasks = (m.tasks || []).map((t) => {
    const span = t && daySpanOf(t.start, t.end)
    return span ? { ...t, start: span.start, end: span.end } : null
  }).filter(Boolean)
  const atom = planningAtomOf({
    resources: tasks.map((t) => ({ id: t.id, label: t.title || t.id })),
    blocks: tasks.map((t) => ({
      id: t.id, resourceId: t.id, start: t.start, end: t.end, label: t.title || '', color: t.color,
      summary: (t.title || '') + ' · ' + t.start + ' → ' + t.end + ' · ' + Math.round(t.progress || 0) + '%',
    })),
    selectActionId: m.onTaskSelectionActionId || '',
    // a little air after the last bar: a one-day task at the end sat flush on the chart's edge
    ...(tasks.length ? { to: plusDays(tasks.map((t) => t.end).sort().pop(), 2) } : {}),
  }, id || 'gantt')
  const progress = {}
  const colors = {}
  for (const t of tasks) {
    progress[t.id] = Math.max(0, Math.min(100, Number(t.progress) || 0)) / 100
    colors[t.id] = t.color
  }
  // the done part in a DARKER shade of the task's own colour: JET's default fill is one dark grey for
  // every bar, so a green project and a red exam showed the same progress
  for (const row of atom.rows) {
    for (const task of row.tasks) {
      const done = shadeOf(colors[task.id], 0.6)
      const value = progress[task.id] || 0
      task.progress = { value, ...(done ? { svgStyle: { fill: done } } : {}) }
      Object.assign(task, ganttLabelOf(value))
    }
  }
  return {
    ...atom,
    isGantt: true,
    selectParam: '_clickedTaskId',
    // scale to fit the plan: the axis unit follows the span (ganttScalesOf)
    ...ganttScalesOf(atom.startDay, atom.endDay),
  }
}

/**
 * oj-gantt's axes for a plan from `startDay` to `endDay`: the unit follows the span, by the same
 * thresholds as the web renderer's ganttScale (libs/mateu ganttGeometry: months counted inclusive —
 * ≤ 18 → month, ≤ 54 → quarter, ≤ 360 → year, else decade). A six-decade programme drawn by months
 * and weeks was thousands of ticks narrower than their labels (negative <rect> widths, and one task
 * on screen); JET has no decade unit, so the longest plans read by years.
 */
export function ganttScalesOf(startDay, endDay) {
  const days = Math.round((Date.parse(endDay) - Date.parse(startDay)) / DAY_MS)
  if (Number.isNaN(days) || days <= 60) return { majorScale: 'weeks', minorScale: 'days' }
  const [ya, ma] = String(startDay).split('-').map(Number)
  const [yb, mb] = String(endDay).split('-').map(Number)
  const months = (yb - ya) * 12 + (mb - ma) + 1
  if (months <= 18) return { majorScale: 'months', minorScale: 'weeks' }
  if (months <= 54) return { majorScale: 'years', minorScale: 'quarters' }
  // a year and a decade both read by years (JET's coarsest unit); the major band repeats it
  return { majorScale: 'years', minorScale: 'years' }
}

/** Redwood's primary ink: the label of a bar drawn OUTSIDE it, on the chart's light background. */
export const GANTT_OUTSIDE_LABEL_INK = '#161513' // design-token-ok: oj-gantt labelStyle is a DVT style object painted onto SVG text, not a CSS cascade — a var() is not resolved there

/**
 * Where a task bar's label goes, and in which ink. A centred label sits over the middle of the
 * bar, so it is only on the dark DONE fill when the task is well past half way (≥ 75%): then it goes
 * inside, white. Otherwise the middle of the bar is its light unfilled part — white there could not
 * be read — so the label goes OUTSIDE, after the bar (before it at the right edge of the chart, or
 * nothing when neither fits: the tooltip still says it), in dark ink on the background.
 */
export function ganttLabelOf(progress) {
  return progress >= 0.75
    ? { labelPosition: ['innerCenter', 'innerStart', 'none'], labelStyle: { fill: '#ffffff' } } // design-token-ok: oj-gantt labelStyle is a DVT style object painted onto SVG text, not a CSS cascade — a var() is not resolved there
    : { labelPosition: ['end', 'start', 'none'], labelStyle: { fill: GANTT_OUTSIDE_LABEL_INK } }
}

/** The id of the task under the pointer: oj-gantt's getContextByNode gives a task bar's row and
 *  index in it ({subId: 'oj-gantt-taskbar', rowIndex, index}); anything else (the row axis, the
 *  background) is no task. */
export function ganttTaskIdAt(atom, ctx) {
  if (!atom || !ctx || ctx.rowIndex == null || ctx.index == null) return null
  if (ctx.subId && !/^oj-gantt-task/.test(ctx.subId)) return null
  const row = (atom.rows || [])[ctx.rowIndex]
  const task = row && row.tasks ? row.tasks[ctx.index] : null
  return task && task.id != null ? task.id : null
}

/** A #rgb / #rrggbb colour with each channel scaled by `factor` (< 1 darker), or null if it is not one. */
export function shadeOf(color, factor) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(color || '').trim())
  if (!m) return null
  const hex = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]
  const channel = (i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * factor).toString(16).padStart(2, '0')
  return '#' + channel(0) + channel(2) + channel(4)
}

/**
 * An oj-gantt event → Mateu { actionId, parameters }, or null if there is no action. Dates to
 * days (inclusive end). `kind`: 'move' | 'resize' | 'open' | 'select' | 'range'.
 */
/** A move or a resize on a board by hours: by whole slots, so a block keeps its minutes; local date and time. */
function hourlyMoveOf(atom, kind, detail) {
  const actionId = kind === 'move' ? atom.moveActionId : atom.resizeActionId
  const context = detail && detail.taskContexts && detail.taskContexts[0]
  const taskId = (context && (context.data ? context.data.id : context.id)) || (detail && detail.taskId)
  const owner = atom.rows.find((r) => r.tasks.some((t) => String(t.id) === String(taskId)))
  const task = owner && owner.tasks.find((t) => String(t.id) === String(taskId))
  if (!actionId || !task) return null
  const slot = atom.slotMinutes * 60000
  const moved = (from, to) => (to ? Math.round((new Date(to).getTime() - new Date(from).getTime()) / slot) * slot : 0)
  const rowId = (detail.rowContext && (detail.rowContext.rowData || detail.rowContext.data) || {}).id || detail.rowId || owner.id
  if (String(rowId).startsWith(GROUP_ROW_PREFIX)) return null
  const startShift = kind === 'move' ? moved(task.start, detail.start || detail.value) : 0
  const endShift = kind === 'move' ? startShift : moved(task.end, detail.end)
  if (!startShift && !endShift && rowId === owner.id) return null
  const at = (value, shift) => localDateTime(new Date(new Date(value).getTime() + shift))
  return { actionId, parameters: { _blockId: task.id, _resourceId: rowId, _start: at(task.start, startShift), _end: at(task.end, endShift) } }
}

export function planningActionOf(atom, kind, detail) {
  if (!atom) return null
  if (atom.byHours && (kind === 'move' || kind === 'resize')) return hourlyMoveOf(atom, kind, detail)
  // the gantt returns instants (the exact point where it was dropped, in UTC): they are rounded to
  // the nearest LOCAL day — a stay starts and ends on days, not at 09:38
  const day = (v) => {
    if (!v) return null
    const text = String(v)
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
    const d = new Date(text)
    return isoDay(new Date(Math.round((d.getTime() - d.getTimezoneOffset() * 60000) / DAY_MS) * DAY_MS))
  }
  const lastNight = (v) => (v ? plusDays(day(v), -1) : null)
  const task = detail && detail.taskContexts && detail.taskContexts[0]
  const taskId = (task && (task.data ? task.data.id : task.id)) || (detail && detail.taskId)
  if (kind === 'move' && atom.moveActionId && taskId) {
    const rowId = detail.rowContext && detail.rowContext.rowData ? detail.rowContext.rowData.id
      : (detail.rowContext && detail.rowContext.data && detail.rowContext.data.id) || detail.rowId
    // a group's header row is no resource
    if (String(rowId || '').startsWith(GROUP_ROW_PREFIX)) return null
    return { actionId: atom.moveActionId, parameters: {
      // start/end: the bar's new bounds (value is the instant under the pointer)
      _blockId: taskId, _resourceId: rowId, _start: day(detail.start || detail.value), _end: lastNight(detail.end) } }
  }
  if (kind === 'resize' && atom.resizeActionId && taskId) {
    const rowId = detail.rowId || (task && task.rowData && task.rowData.id)
      || (task && task.rowContext && task.rowContext.rowData && task.rowContext.rowData.id)
    return { actionId: atom.resizeActionId, parameters: {
      _blockId: taskId, _resourceId: rowId, _start: day(detail.start), _end: lastNight(detail.end) } }
  }
  if (kind === 'open' && atom.openActionId && taskId) return { actionId: atom.openActionId, parameters: { _blockId: taskId } }
  // the Gantt (Gantt.onTaskSelectionActionId) receives the task as _clickedTaskId; the tape chart, _blockId
  if (kind === 'select' && atom.selectActionId && taskId) return { actionId: atom.selectActionId, parameters: { [atom.selectParam || '_blockId']: taskId } }
  if (kind === 'range' && atom.rangeSelectActionId && detail && detail.rowId && detail.start && detail.end) {
    const [a, b] = [day(detail.start), day(detail.end)].sort((x, y) => x.localeCompare(y))
    return { actionId: atom.rangeSelectActionId, parameters: { _resourceId: detail.rowId, _start: a, _end: b } }
  }
  return null
}


// ── listings: row tones (@RowStatus) and groups/totals (@GroupBy/@Aggregate) ──────────────────
// Same contract as libs/mateu listingGroups.ts / rowTone.ts (the web renderer): the crud brings
// groupBy and rowStatusField; the columns, `aggregate`; the search (data.crud), `aggregates` (of
// the filtered set) and `groups` (per group, in order).

export const ROW_TONES = { success: 'success', warning: 'warning', danger: 'danger', error: 'danger', info: 'info', neutral: 'neutral', none: 'neutral' }

export function rowToneOf(row, field) {
  if (!row || !field) return null
  let v = row[field]
  if (v && typeof v === 'object') v = v.type != null ? v.type : v.value
  return v == null ? null : (ROW_TONES[String(v).toLowerCase()] || null)
}

export function toneRows(rows, field) {
  if (!field) return rows
  return rows.map((r) => {
    const tone = rowToneOf(r, field)
    return tone ? { ...r, _tone: tone } : r
  })
}

export function formatAggregate(value, col) {
  if (value == null) return ''
  if (col.dataType === 'money' || col.stereotype === 'money')
    return moneyNumberText(value)
  if (col.aggregate === 'count') return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Math.round(value))
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)
}

export function aggregatableColumns(md) {
  return (md.columns || []).map((c) => c.metadata || c).filter((c) => c && c.id)
}

/** The per-column totals (text) or null if there is nothing to total. */
export function aggregateFootersOf(md, listing) {
  const aggregates = listing && listing.aggregates
  const cols = aggregatableColumns(md)
  if (!aggregates || !cols.some((c) => c.aggregate)) return null
  const out = {}
  for (const c of cols) if (c.aggregate && aggregates[c.id] != null) out[c.id] = formatAggregate(aggregates[c.id], c)
  const first = cols[0]
  if (first && out[first.id] == null) {
    const total = listing.page && listing.page.totalElements
    out[first.id] = md.groupBy && first.id === md.groupBy && total != null ? 'Total (' + total + ')' : 'Total'
  }
  return out
}

/** GROUP rows interleaved where the groupBy value changes (rows arrive sorted). */
export function groupedRows(rows, md, listing) {
  const groupBy = md.groupBy
  const groups = (listing && listing.groups) || []
  if (!groupBy || !groups.length) return rows
  const cols = aggregatableColumns(md)
  // the heading goes in the FIRST drawn column (a multi-line listing draws its line-1 columns),
  // so it reads from the start of the row — a group column at the end of a wide table left the
  // heading row looking empty, its text scrolled out of view (libs/mateu listingGroups.ts). In
  // another column than the group's, the heading names it: «Currency: EUR (3)».
  const drawn = cols.filter((c) => !(Number(c.line) > 1))
  const labelCol = (drawn[0] || cols[0] || {}).id
  const groupCol = cols.find((c) => c.id === groupBy)
  const named = labelCol !== groupBy && groupCol && groupCol.label ? String(groupCol.label).trim() : ''
  const out = []
  let last
  // one key function for the group a row is in AND the rows a group counts: a row with no value is
  // in the '' group, and String(null) is 'null' — counting with it gave that group « (0)»
  const keyOf = (row) => String(row[groupBy] == null ? '' : row[groupBy])
  rows.forEach((row, i) => {
    const key = keyOf(row)
    if (i === 0 || key !== last) {
      const g = groups.find((x) => String(x.value) === key)
        || { value: key, count: rows.filter((r) => keyOf(r) === key).length, aggregates: {} }
      const groupRow = { _rowNumber: '__mateuGroup:' + i + ':' + key, _group: true, _tone: 'group' }
      // a date / date-time group reads like its cells (the UI's locale), not as the raw ISO value
      const typed = groupCol || cols.find((c) => c.id === labelCol) || {}
      const value = typeof g.value === 'string' && /^(date|dateTime|time)$/.test(typed.dataType || '')
        ? temporalText(g.value, typed.dataType) : g.value
      for (const c of cols) {
        groupRow[c.id] = c.id === labelCol ? (named ? named + ': ' : '') + value + ' (' + g.count + ')'
          : c.aggregate ? formatAggregate((g.aggregates || {})[c.id], c) : ''
        // a column that paints its LABEL cell (a date, an amount, an enum — listing.mjs
        // labelCellRows) reads <id>__labelCell: without it the group row was blank there (the
        // audit History dialog grouped by its `when`, Explorer N5)
        groupRow[c.id + '__labelCell'] = groupRow[c.id]
      }
      out.push(groupRow)
      last = key
    }
    out.push(row)
  })
  return out
}
