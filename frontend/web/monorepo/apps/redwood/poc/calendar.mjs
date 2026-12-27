// CALENDAR (Calendar → isCalendar atom). JET has no calendar: the grid is drawn with
// Redwood's tokens; the view selector is JET's oj-buttonset-one and the events, links.
// ALL views (month, week, day, list, year, rolling, past) come precomputed in the atom — VB's CSP
// does not compute dates in the template — and switching view is DOM state (installCalendars):
// without re-projecting or asking the server. A drill-down (a year view's day or month, a "+N more")
// asks the server when the Calendar has a viewActionId; otherwise it switches locally AND moves a
// local anchor: installCalendars re-runs calendarAtomOf at that date and paints the views itself
// (paintLocalCalendar) over the bound ones, until the server sends the calendar again. Same rules as libs/mateu calendarModel.ts (ISO dates in UTC, so
// that no time zone moves a day; the multi-day event on all its days; by start time).
// Its words follow the UI's language like the web renderer's: weekday and month names from Intl in
// the UI's locale (i18n.mjs uiLocale), the view names and Today/+ Create from the chrome catalogue.

import { chromeText, uiLocale } from './i18n.mjs'
import { surfaceAtomOf } from './surfaces.mjs'

const toUtc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) }
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10)
export const calAddDays = (iso, n) => fromUtc(toUtc(iso) + n * 86400000)
/** 0 = Monday … 6 = Sunday */
export const calWeekday = (iso) => (new Date(toUtc(iso)).getUTCDay() + 6) % 7
const firstOfMonth = (iso) => iso.slice(0, 8) + '01'
const lastOfMonth = (iso) => { const [y, m] = iso.split('-').map(Number); return fromUtc(Date.UTC(y, m, 0)) }
const datesBetween = (from, to) => { const out = []; for (let d = from; d <= to; d = calAddDays(d, 1)) out.push(d); return out }

/** Every view the Calendar knows; Spectra's oj-sp-calendar draws only the first four (SP_VIEWS). */
export const CAL_VIEWS = ['month', 'week', 'day', 'list', 'year', 'rolling', 'past']
/** The length of the rolling / past views: the wire's rollingDays / pastDays, absent (or not a
 *  positive whole number) → 30. */
export const calSpanOf = (n) => (Number.isInteger(n) && n > 0 ? n : 30)

export function calPeriod(view, anchor, opts = {}) {
  if (view === 'day') return { from: anchor, to: anchor }
  if (view === 'year') return { from: anchor.slice(0, 4) + '-01-01', to: anchor.slice(0, 4) + '-12-31' }
  if (view === 'rolling') return { from: anchor, to: calAddDays(anchor, calSpanOf(opts.rollingDays) - 1) }
  if (view === 'past') return { from: calAddDays(anchor, -(calSpanOf(opts.pastDays) - 1)), to: anchor }
  if (view === 'week') { const monday = calAddDays(anchor, -calWeekday(anchor)); return { from: monday, to: calAddDays(monday, 6) } }
  return { from: firstOfMonth(anchor), to: lastOfMonth(anchor) }
}

export const calEventsOn = (events, date) => (events || [])
  .filter((e) => e.date && e.date <= date && (e.endDate || e.date) >= date)
  .map((e, i) => ({ e, i }))
  .sort((a, b) => (a.e.startTime || '').localeCompare(b.e.startTime || '') || a.i - b.i)
  .map(({ e }) => e)

const TONES = { info: 1, success: 1, warning: 1, danger: 1, neutral: 1 }
const dayNum = (iso) => Number(iso.slice(8))

const calFormatters = new Map()
/** An ISO date written in `locale` with Intl `options`, in UTC (no time zone moves a day); a
 *  malformed locale (a server's "en_GB") falls back to en-US instead of breaking the page. */
export function calFormat(iso, locale, options) {
  const key = locale + '|' + JSON.stringify(options)
  let f = calFormatters.get(key)
  if (!f) {
    try { f = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }) } catch (e) {
      f = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' })
    }
    calFormatters.set(key, f)
  }
  return f.format(new Date(toUtc(iso)))
}
/** The seven weekday names, Monday first (2024-01-01 is a Monday). */
export const calWeekdayNames = (locale) => Array.from({ length: 7 }, (_, i) => calFormat(calAddDays('2024-01-01', i), locale, { weekday: 'short' }))
const calLongDate = (iso, locale) => calFormat(iso, locale, { weekday: 'long', day: 'numeric', month: 'long' })
const calEventCount = (n) => (n === 1 ? chromeText('calendarOneEvent') : chromeText('calendarEvents', { count: n }))

/** The chrome key of a view's name. */
const CAL_VIEW_KEYS = { month: 'calendarMonth', week: 'calendarWeek', day: 'calendarDay', list: 'calendarList', year: 'calendarYear', rolling: 'calendarRolling', past: 'calendarPast' }
/** A view's name in the UI's language; rolling / past carry their length ("Next 30 days"). */
export const calViewLabel = (v, opts = {}) => (CAL_VIEW_KEYS[v]
  ? chromeText(CAL_VIEW_KEYS[v], v === 'rolling' ? { count: calSpanOf(opts.rollingDays) } : v === 'past' ? { count: calSpanOf(opts.pastDays) } : null)
  : v)

/**
 * The DRILL RULE: where a drill-down (a year view's day or month, a "+N more") towards `target`
 * (day | month) goes. `{ kind: 'action', view: target }` when the Calendar has a viewActionId (the
 * server decides: it gets `_view` and `_date`); `{ kind: 'local', view }` when the Calendar declares
 * that view (or, for a day, at least month) and switches itself; null when there is no drill (the
 * element is not clickable).
 */
export function calDrillOf(m, target) {
  if (!m || (target !== 'day' && target !== 'month')) return null
  if (m.viewActionId) return { kind: 'action', view: target }
  const views = (m.views || []).filter((v) => CAL_VIEWS.includes(v))
  if (views.includes(target)) return { kind: 'local', view: target }
  if (target === 'day' && views.includes('month')) return { kind: 'local', view: 'month' }
  return null
}

/** CalendarPage's toolbar labels come from the server in English, through the app's Translator:
 *  when one comes back exactly as Mateu wrote it (the Translator does not know it), it is drawn in
 *  the UI's language; a translated label is left alone (libs/mateu builtInButtonLabels.ts). */
export function calBuiltInLabel(actionId, params, label) {
  const builtIn = actionId === 'switchCalendarView'
    ? ({ month: ['Month', 'calendarMonth'], week: ['Week', 'calendarWeek'], day: ['Day', 'calendarDay'], list: ['List', 'calendarList'], year: ['Year', 'calendarYear'],
      rolling: [/^Next (\d+) days$/, 'calendarRolling'], past: [/^Past (\d+) days$/, 'calendarPast'] })[params && params._view]
    : ({ goCalendarToday: ['Today', 'calendarToday'], createCalendarEvent: ['+ Create', 'calendarCreate'] })[actionId]
  if (!Array.isArray(builtIn)) return label
  if (builtIn[0] instanceof RegExp) {
    const hit = builtIn[0].exec(label)
    return hit ? chromeText(builtIn[1], { count: Number(hit[1]) }) : label
  }
  return label === builtIn[0] ? chromeText(builtIn[1]) : label
}

let calendarSeq = 0
/** The calendar atom, with the four views precomputed. */
export function calendarAtomOf(m, id, today = new Date().toISOString().slice(0, 10), nav = null, locale = uiLocale()) {
  const anchor = m.month || today
  const longDate = (iso) => calLongDate(iso, locale)
  const events = m.events || []
  const days = {}
  for (const d of m.days || []) if (d && d.date) days[d.date] = d
  const dayAction = m.dayActionId || ''
  const chipOf = (e, withTime) => {
    const time = withTime && e.startTime ? e.startTime + (e.endTime ? '–' + e.endTime : '') : ''
    return {
      id: e.id || '', title: e.title || '', date: e.date || '', time,
      text: (time ? time + ' ' : '') + (e.title || ''),
      actionId: e.actionId || '',
      clickable: e.actionId ? 'true' : 'false',
      // an OBJECT: JET's :style does not apply a CSS string
      // the event's colour is a soft wash behind the chip (body-colour text), never a bar on its edge
      style: e.color ? { backgroundColor: `color-mix(in srgb, ${e.color} 18%, transparent)` } : {},
    }
  }
  const cellOf = (date, withTime) => {
    const info = days[date] || {}
    const evs = calEventsOn(events, date)
    return {
      date, num: String(dayNum(date)), blank: false,
      label: info.label || '',
      cls: 'mateu-cal-cell' + (info.tone && TONES[info.tone] ? ' mateu-cal-' + info.tone : '')
        + (date === today ? ' mateu-cal-today' : '') + (dayAction ? ' mateu-cal-clickable' : ''),
      ariaLabel: longDate(date) + (info.label ? ', ' + info.label : '') + (evs.length ? ', ' + calEventCount(evs.length) : ''),
      events: evs.map((e) => chipOf(e, withTime)),
    }
  }
  // month: cells from Monday to Sunday, blank outside the month
  const month = calPeriod('month', anchor)
  const monthCells = Array.from({ length: calWeekday(month.from) }, () => ({ blank: true, cls: 'mateu-cal-cell mateu-cal-blank', events: [], label: '', num: '', date: '' }))
  monthCells.push(...datesBetween(month.from, month.to).map((d) => cellOf(d, false)))
  while (monthCells.length % 7) monthCells.push({ blank: true, cls: 'mateu-cal-cell mateu-cal-blank', events: [], label: '', num: '', date: '' })
  const week = calPeriod('week', anchor)
  const weekDates = datesBetween(week.from, week.to)
  const agenda = datesBetween(month.from, month.to)
    .map((date) => ({ date, cell: cellOf(date, true) }))
    .filter((x) => x.cell.events.length)
    .map(({ date, cell }) => ({ date, dateLabel: longDate(date), label: cell.label, cls: cell.cls.replace('mateu-cal-cell', 'mateu-cal-agenda-date'), events: cell.events }))
  const view = CAL_VIEWS.includes(m.view) ? m.view : 'month'
  const views = (m.views || []).filter((v) => CAL_VIEWS.includes(v))
  const dows = calWeekdayNames(locale)
  const opts = { rollingDays: m.rollingDays, pastDays: m.pastDays }
  const rangeTitle = ({ from, to }) => calFormat(from, locale, { day: 'numeric', month: 'short' }) + ' – ' + calFormat(to, locale, { day: 'numeric', month: 'short', year: 'numeric' })
  // the drill-downs (calDrillOf): the elements carry the REQUESTED target, the click resolves it
  const drillDay = calDrillOf(m, 'day') ? 'day' : ''
  const drillMonth = calDrillOf(m, 'month') ? 'month' : ''
  // year: twelve mini-months, Monday first; a day's tone tints it, its events mark it
  const year = anchor.slice(0, 4)
  const yearBlank = { blank: true, date: '', num: '', cls: 'mateu-cal-ymd mateu-cal-ymd-blank', title: '', drill: '', role: null, tabindex: null }
  const yearDows = Array.from({ length: 7 }, (_, i) => calFormat(calAddDays('2024-01-01', i), locale, { weekday: 'narrow' }))
  const yearMonths = Array.from({ length: 12 }, (_, i) => {
    const first = year + '-' + String(i + 1).padStart(2, '0') + '-01'
    const cells = Array.from({ length: calWeekday(first) }, () => ({ ...yearBlank }))
    for (const d of datesBetween(first, lastOfMonth(first))) {
      const info = days[d] || {}
      const n = calEventsOn(events, d).length
      cells.push({
        blank: false, date: d, num: String(dayNum(d)),
        cls: 'mateu-cal-ymd' + (info.tone && TONES[info.tone] ? ' mateu-cal-' + info.tone : '') + (d === today ? ' mateu-cal-today' : '')
          + (n ? ' mateu-cal-ymd-busy' : '') + (drillDay ? ' mateu-cal-clickable' : ''),
        title: longDate(d) + (info.label ? ', ' + info.label : '') + (n ? ', ' + calEventCount(n) : ''),
        drill: drillDay, role: drillDay ? 'button' : null, tabindex: drillDay ? '0' : null,
      })
    }
    return {
      month: first, name: calFormat(first, locale, { month: 'long' }),
      cls: 'mateu-cal-ymonth-name' + (drillMonth ? ' mateu-cal-clickable' : ''),
      drill: drillMonth, role: drillMonth ? 'button' : null, tabindex: drillMonth ? '0' : null,
      // each month carries the initials: a template loop inside the months' loop sees only its month
      dows: yearDows,
      cells,
    }
  })
  // rolling / past: a strip of 7 columns from the FIRST date; up to 3 entries a day, then "+N more"
  const stripOf = ({ from, to }) => datesBetween(from, to).map((d, i) => {
    const c = cellOf(d, true)
    const hidden = c.events.slice(3)
    return {
      ...c,
      head: dows[calWeekday(d)] + ' ' + dayNum(d) + (i === 0 || dayNum(d) === 1 ? ' ' + calFormat(d, locale, { month: 'short' }) : ''),
      events: c.events.slice(0, 3),
      hasMore: hidden.length > 0,
      moreText: hidden.length ? chromeText('calendarMore', { count: hidden.length }) : '',
      moreTitle: hidden.map((e) => e.title).join('\n'),
      moreDrill: drillDay,
      moreCls: 'mateu-cal-more' + (drillDay ? ' mateu-cal-clickable' : ''),
      moreRole: drillDay ? 'button' : null,
      moreTabindex: drillDay ? '0' : null,
    }
  })
  const rolling = calPeriod('rolling', anchor, opts)
  const past = calPeriod('past', anchor, opts)
  // Spectra draws month/week/day/list only: a Calendar that offers (or shows) another view keeps
  // the drawn grid, which has them all
  const spectra = [view, ...views, ...(nav ? nav.views : [])].every((v) => SP_VIEWS.includes(v))
  // what a LOCAL drill re-anchors from (installCalendars → calendarAtomOf again at the new date);
  // a server-side drill (viewActionId) or a Calendar with nothing to drill needs none
  const drills = !m.viewActionId && (drillDay || drillMonth) && [view, ...views].some((v) => v === 'year' || v === 'rolling' || v === 'past')
  const localModel = drills ? JSON.stringify({
    month: anchor, view, views, events, days: m.days || [], dayActionId: dayAction,
    rollingDays: m.rollingDays, pastDays: m.pastDays,
  }) : ''
  return {
    isCalendar: true,
    // the Spectra calendar (oj-sp-calendar) that installCalendars mounts over the drawn grid; the
    // grid stays as the fallback while it loads, or when the component cannot be loaded
    spSpec: spectra ? JSON.stringify(spCalendarSpecOf(m, nav, today)) : '',
    viewActionId: m.viewActionId || '',
    localModel,
    // a CalendarPage's toolbar folded into the calendar: the fallback grid keeps it as plain buttons
    navButtons: nav ? nav.buttons : [],
    // unique on the page: two calendars of one id (a YAML one and a Java island's, both «calendar»)
    // swapped their events, views and periods
    calId: 'mateuCal-' + String(id || 'calendar').replace(/[^A-Za-z0-9_-]/g, '_') + '-' + (++calendarSeq),
    view,
    dayActionId: dayAction,
    hasSwitcher: views.length > 1,
    viewOptions: views.map((v) => ({ value: v, label: calViewLabel(v, opts) })),
    titles: {
      month: calFormat(anchor, locale, { month: 'long', year: 'numeric' }),
      week: calFormat(week.from, locale, { day: 'numeric', month: 'short' }) + ' – ' + calFormat(week.to, locale, { day: 'numeric', month: 'short', year: 'numeric' }),
      day: calFormat(anchor, locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      list: calFormat(anchor, locale, { month: 'long', year: 'numeric' }),
      year,
      rolling: rangeTitle(rolling),
      past: rangeTitle(past),
    },
    dows,
    monthCells,
    weekHeads: weekDates.map((d) => dows[calWeekday(d)] + ' ' + dayNum(d)),
    weekCells: weekDates.map((d) => cellOf(d, true)),
    dayHead: longDate(anchor),
    dayCells: [cellOf(anchor, true)],
    agenda,
    hasAgenda: agenda.length > 0,
    yearMonths,
    rollingCells: stripOf(rolling),
    pastCells: stripOf(past),
  }
}

// ── Spectra's calendar (oj-sp-calendar) ──────────────────────────────────────────
// Spectra HAS a calendar (FullCalendar inside, Redwood-styled): month/week/day/list, its own
// toolbar (title + date picker, ‹ › Today, + Create, the view buttonset). It is fed a DataProvider
// of {id, eventTitle, start, end, allDay, calendarProvider}; colours come from the PROVIDER and are
// one of six Redwood keys (it ignores a per-event colour), so each wire colour maps to the closest
// key. Clicking an event writes `selected` (selectionMode single) — that is our openCalendarEvent.
// Wire features it has no prop for are added on its DOM (FullCalendar stamps data-date on every
// cell): the per-date tone + label (CalendarDay) and the clickable dates (dayActionId).

/** Spectra's event colours (EventColors in oj-sp/calendar) by hue: [key, hue]. */
const SP_EVENT_HUES = [['rose', 355], ['sienna', 30], ['pine', 130], ['teal', 185], ['blue', 215], ['plum', 290]]

/** The Spectra colour key closest to a wire colour (#rgb / #rrggbb); grey or unreadable → teal. */
export function spColorKeyOf(color) {
  const hex = String(color || '').trim().replace(/^#/, '')
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return 'teal'
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max - min < 0.08) return 'teal'
  const d = max - min
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + 360) % 360
  let best = SP_EVENT_HUES[0]
  const dist = (a) => Math.min(Math.abs(a - h), 360 - Math.abs(a - h))
  for (const k of SP_EVENT_HUES) if (dist(k[1]) < dist(best[1])) best = k
  return best[0]
}

const SP_VIEWS = ['month', 'week', 'day', 'list']

/** The calendar toolbar a CalendarPage puts above its Calendar (HorizontalLayout of Buttons:
 *  ‹ Today › [views…] [+ Create]) → its actions, so Spectra's own toolbar runs them; null when
 *  the row is anything else (then it stays a row of buttons and the calendar navigates alone). */
export function calendarPageToolbarOf(node, advertised = []) {
  const md = node && node.metadata
  if (!md || md.type !== 'HorizontalLayout') return null
  const kids = (node.children || []).filter(Boolean)
  if (!kids.length || !kids.every((k) => k.metadata && k.metadata.type === 'Button')) return null
  // a jump to any date (the title's date picker) needs goCalendarToDate on the server (3.0-beta.13+):
  // used only when the page advertises it, so an older backend never receives an action it lacks
  const goTo = advertised.includes('goCalendarToDate') ? 'goCalendarToDate' : ''
  const nav = { prev: '', today: '', next: '', goTo, viewAction: '', views: [], create: '', createLabel: '', buttons: [] }
  for (const k of kids) {
    const b = k.metadata
    const id = b.actionId || ''
    const label = calBuiltInLabel(id, b.parameters, String(b.label || ''))
    nav.buttons.push({ label, actionId: id, params: JSON.stringify(b.parameters || {}) })
    if (id === 'previousCalendarMonth') nav.prev = id
    else if (id === 'nextCalendarMonth') nav.next = id
    else if (id === 'goCalendarToday') nav.today = id
    else if (id === 'switchCalendarView' && b.parameters && CAL_VIEWS.includes(b.parameters._view)) {
      nav.viewAction = id
      nav.views.push(b.parameters._view)
    } else if (id === 'createCalendarEvent') {
      nav.create = id
      nav.createLabel = label.replace(/^\+\s*/, '')
    } else return null
  }
  return nav.prev && nav.next ? nav : null
}

/** What oj-sp-calendar is fed for a wire Calendar (+ the page toolbar's actions, when a
 *  CalendarPage drives it). Dates are LOCAL ISO strings (no Z), as FullCalendar places them in the
 *  browser's zone: a UTC midnight would move an all-day event to the day before west of Greenwich. */
export function spCalendarSpecOf(m, nav = null, today = new Date().toISOString().slice(0, 10)) {
  const anchor = m.month || today
  const colours = []
  const events = (m.events || []).filter((e) => e && e.date).map((e, i) => {
    const key = spColorKeyOf(e.color)
    if (!colours.includes(key)) colours.push(key)
    const timed = !!e.startTime
    const end = e.endDate || e.date
    return {
      id: e.id || 'event-' + i,
      eventTitle: e.title || '',
      start: e.date + 'T' + (timed ? e.startTime : '00:00:00'),
      end: timed ? end + 'T' + (e.endTime || e.startTime) : end + 'T23:59:59',
      allDay: !timed,
      calendarProvider: key,
    }
  })
  const actions = {}
  for (const [i, e] of (m.events || []).filter((x) => x && x.date).entries()) {
    if (e.actionId) actions[e.id || 'event-' + i] = { actionId: e.actionId, id: e.id || '', title: e.title || '', date: e.date }
  }
  const days = {}
  for (const d of m.days || []) if (d && d.date) days[d.date] = { tone: TONES[d.tone] ? d.tone : '', label: d.label || '' }
  const view = SP_VIEWS.includes(m.view) ? m.view : 'month'
  // the views the user may switch between: the page toolbar's (server-side) or the Calendar's own
  const offered = nav ? nav.views : (m.views || []).filter((v) => SP_VIEWS.includes(v))
  const views = offered.length ? offered : [view]
  const onOff = (v) => (views.includes(v) || v === view ? 'on' : 'off')
  return {
    events,
    // displayName: Spectra appends it to each event's accessible name («Meeting, <calendar>») — a
    // colour key means nothing to a screen reader, and without one it read «Meeting, undefined»
    providers: colours.map((c) => ({ name: c, color: c, displayName: '' })),
    focusDate: anchor + 'T12:00:00',
    anchor,
    view,
    displayOptions: {
      monthView: onOff('month'), weekView: onOff('week'), dayView: onOff('day'), listView: onOff('list'),
      createEvent: nav && nav.create ? 'on' : 'off',
      createEventLabel: nav && nav.createLabel ? nav.createLabel : '',
      calendars: 'off', eventDetailMode: 'off', firstDayOfWeek: 'monday',
    },
    actions,
    days,
    dayActionId: m.dayActionId || '',
    nav: nav || null,
  }
}

/** A local date (YYYY-MM-DD) of an ISO value written by the calendar. */
const localDateOf = (iso) => {
  const d = new Date(iso)
  if (isNaN(d.valueOf())) return ''
  const p = (n) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}

/** Which page action a navigation inside oj-sp-calendar maps to (the server owns the period):
 *  the period with today → Today, one step after/before → ›/‹, the same period → nothing; any
 *  other jump (the title's date picker) → goCalendarToDate with that `_date` when the page
 *  advertises it, else null (the calendar is put back). */
export function spNavActionOf(nav, view, anchor, toIso, today = localDateOf(new Date().toISOString())) {
  if (!nav) return null
  const to = toIso.length === 10 ? toIso : localDateOf(toIso)
  if (!to) return null
  const v = view === 'list' ? 'month' : view
  const inPeriod = (d, a) => { const p = calPeriod(v, a); return d >= p.from && d <= p.to }
  if (inPeriod(to, anchor)) return { kind: 'same' }
  const step = (n) => (v === 'day' ? calAddDays(anchor, n) : v === 'week' ? calAddDays(anchor, 7 * n) : shiftMonth(anchor, n))
  if (inPeriod(to, step(1))) return { kind: 'action', actionId: nav.next }
  if (inPeriod(to, step(-1))) return { kind: 'action', actionId: nav.prev }
  if (nav.today && inPeriod(today, to)) return { kind: 'action', actionId: nav.today }
  if (nav.goTo) return { kind: 'action', actionId: nav.goTo, params: { _date: to } }
  return null
}
const shiftMonth = (iso, n) => {
  const [y, mo] = iso.split('-').map(Number)
  return fromUtc(Date.UTC(y, mo - 1 + n, 1))
}

// ── DOM behaviour (once per document) ────────────────────────────────────────────
let calendarSink = null
export function setCalendarActionSink(fn) { calendarSink = typeof fn === 'function' ? fn : null }

export function installCalendars(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || doc.__mateuCalendars) return
  doc.__mateuCalendars = true
  mountSpCalendars(doc)
  // switching view: the oj-buttonset-one does NOT bubble valueChanged; capture does see it
  doc.addEventListener('valueChanged', (e) => {
    const set = e.target
    if (!set || !set.hasAttribute || !set.hasAttribute('data-cal-switch')) return
    const cal = set.closest('.mateu-cal')
    if (cal && e.detail && e.detail.value) cal.setAttribute('data-cal-shown', e.detail.value)
  }, true)
  const run = (target) => {
    const chip = target.closest('[data-cal-event]')
    const cal = target.closest('.mateu-cal')
    if (!cal) return false
    // a drill-down: before the cell it sits in (a "+N more" inside a day cell); an empty
    // data-cal-drill (no drill possible) lets the click reach the cell
    const drill = target.closest('[data-cal-drill]')
    if (drill && cal.contains(drill) && drill.getAttribute('data-cal-drill')) {
      return calendarDrill(cal, drill.getAttribute('data-cal-drill'), drill.getAttribute('data-cal-drill-date') || '')
    }
    if (!calendarSink) return false
    const navButton = target.closest('[data-cal-nav-action]')
    if (navButton) {
      let params = {}
      try { params = JSON.parse(navButton.getAttribute('data-cal-nav-params') || '{}') } catch (e) { params = {} }
      calendarSink(navButton.getAttribute('data-cal-nav-action'), params, surfaceAtomOf(cal))
      return true
    }
    if (chip) {
      if (chip.getAttribute('data-cal-clickable') !== 'true') return false
      calendarSink(chip.getAttribute('data-cal-action'), {
        _clickedEvent: { id: chip.getAttribute('data-cal-event'), title: chip.getAttribute('data-cal-title'), date: chip.getAttribute('data-cal-date') },
      }, surfaceAtomOf(cal))
      return true
    }
    const cell = target.closest('[data-cal-date]')
    const action = cal.getAttribute('data-day-action')
    if (cell && action && cell.getAttribute('data-cal-date')) {
      calendarSink(action, { _date: cell.getAttribute('data-cal-date') }, surfaceAtomOf(cal))
      return true
    }
    return false
  }
  // the chips are anchors (focusable, `href="#"`): a handled click must ALSO cancel the anchor's
  // own navigation, or the browser goes to `/#` and VB's router reboots the whole app — the action
  // never ran and the page (its map included) was torn down (walkthrough: «the click fired a nav
  // chain»)
  doc.addEventListener('click', (e) => {
    if (e.target && e.target.closest && run(e.target)) { e.preventDefault(); e.stopPropagation() }
  }, true)
  doc.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.closest && e.target.closest('.mateu-cal') && run(e.target)) e.preventDefault()
  }, true)
}

/** A drill-down towards `target` (day | month) at `date` on a drawn calendar: the drill rule
 *  (calDrillOf) — the viewActionId's action with `_view` / `_date`, else a local switch that moves
 *  the local anchor. True when something ran. */
export function calendarDrill(cal, target, date) {
  if (!date) return false
  const viewAction = cal.getAttribute('data-cal-view-action') || ''
  if (viewAction) {
    if (!calendarSink) return false
    calendarSink(viewAction, { _view: target, _date: date }, surfaceAtomOf(cal))
    return true
  }
  let model
  try { model = JSON.parse(cal.getAttribute('data-cal-model') || '') } catch (e) { return false }
  const drill = calDrillOf(model, target)
  if (!drill) return false
  paintLocalCalendar(cal, calendarAtomOf({ ...model, month: date, view: drill.view }, 'local'))
  cal.setAttribute('data-cal-shown', drill.view)
  const switcher = cal.querySelector('[data-cal-switch]')
  if (switcher) switcher.value = drill.view
  return true
}

// ── the local anchor: the views painted by hand (the same markup as the template's) ───────
function calEl(doc, tag, attrs, ...kids) {
  const e = doc.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue
    if (k === 'text') e.textContent = v
    else if (k === 'style') { for (const [p, val] of Object.entries(v)) if (e.style) e.style[p] = val }
    else e.setAttribute(k, String(v))
  }
  for (const c of kids.flat(Infinity)) if (c) e.appendChild(c)
  return e
}
const calChipEl = (doc, c, withTitle = true) => calEl(doc, 'a', {
  href: '#', class: 'mateu-cal-chip', style: c.style, title: withTitle ? c.text : null,
  'data-cal-event': c.id, 'data-cal-title': c.title, 'data-cal-date': c.date, 'data-cal-action': c.actionId, 'data-cal-clickable': c.clickable,
  text: c.text,
})
const calTopEl = (doc, c, num) => calEl(doc, 'div', { class: 'mateu-cal-top' },
  calEl(doc, 'span', { class: 'mateu-cal-label', text: c.label }), calEl(doc, 'span', { class: 'mateu-cal-num', text: num }))
const calCellEl = (doc, c) => calEl(doc, 'div', { class: c.cls, 'data-cal-date': c.date, 'aria-label': c.ariaLabel }, calTopEl(doc, c, c.num), (c.events || []).map((e) => calChipEl(doc, e)))
const calStripCellEl = (doc, c) => calEl(doc, 'div', { class: c.cls, 'data-cal-date': c.date, 'aria-label': c.ariaLabel },
  calTopEl(doc, c, c.head), c.events.map((e) => calChipEl(doc, e)),
  c.hasMore ? calEl(doc, 'span', { class: c.moreCls, title: c.moreTitle, role: c.moreRole, tabindex: c.moreTabindex, 'data-cal-drill': c.moreDrill, 'data-cal-drill-date': c.date, text: c.moreText }) : null)

/** The calendar's views for another anchor (an atom of calendarAtomOf), painted in a
 *  `.mateu-cal-local` block that replaces the bound views (and their titles) on screen. */
export function paintLocalCalendar(cal, a) {
  const doc = cal.ownerDocument
  for (const old of cal.querySelectorAll('.mateu-cal-local, .mateu-cal-local-title')) old.remove()
  const head = cal.querySelector('.mateu-cal-head')
  if (head) {
    const before = head.querySelector('[data-cal-switch]')
    for (const v of CAL_VIEWS) {
      const t = calEl(doc, 'span', { class: 'oj-typography-subheading-sm mateu-cal-title mateu-cal-local-title', 'data-for': v, text: a.titles[v] })
      if (before && before.parentNode === head) head.insertBefore(t, before)
      else head.appendChild(t)
    }
  }
  const local = calEl(doc, 'div', { class: 'mateu-cal-local' },
    calEl(doc, 'div', { class: 'mateu-cal-view mateu-cal-grid', 'data-for': 'month' },
      a.dows.map((d) => calEl(doc, 'div', { class: 'mateu-cal-dow', text: d })), a.monthCells.map((c) => calCellEl(doc, c))),
    calEl(doc, 'div', { class: 'mateu-cal-view mateu-cal-grid mateu-cal-week', 'data-for': 'week' },
      a.weekHeads.map((d) => calEl(doc, 'div', { class: 'mateu-cal-dow', text: d })), a.weekCells.map((c) => calCellEl(doc, c))),
    calEl(doc, 'div', { class: 'mateu-cal-view mateu-cal-grid mateu-cal-day', 'data-for': 'day' },
      calEl(doc, 'div', { class: 'mateu-cal-dow', text: a.dayHead }), a.dayCells.map((c) => calCellEl(doc, c))),
    calEl(doc, 'div', { class: 'mateu-cal-view mateu-cal-agenda', 'data-for': 'list' },
      a.hasAgenda ? null : calEl(doc, 'div', { class: 'oj-text-color-secondary oj-sm-padding-4x', text: chromeText('noEvents') }),
      a.agenda.map((d) => [
        calEl(doc, 'div', { class: d.cls, 'data-cal-date': d.date }, calEl(doc, 'span', { text: d.dateLabel }), calEl(doc, 'span', { class: 'mateu-cal-label', text: d.label })),
        calEl(doc, 'div', { class: 'mateu-cal-agenda-entries' }, d.events.map((e) => calChipEl(doc, e, false))),
      ])),
    calEl(doc, 'div', { class: 'mateu-cal-view mateu-cal-year', 'data-for': 'year' },
      a.yearMonths.map((mo) => calEl(doc, 'div', { class: 'mateu-cal-ymonth' },
        calEl(doc, 'div', { class: mo.cls, role: mo.role, tabindex: mo.tabindex, 'data-cal-drill': mo.drill, 'data-cal-drill-date': mo.month, text: mo.name }),
        calEl(doc, 'div', { class: 'mateu-cal-ygrid' },
          mo.dows.map((d) => calEl(doc, 'div', { class: 'mateu-cal-ydow', text: d })),
          mo.cells.map((c) => calEl(doc, 'div', { class: c.cls, title: c.title || null, 'aria-label': c.title || null, role: c.role, tabindex: c.tabindex, 'data-cal-drill': c.drill, 'data-cal-drill-date': c.date, text: c.num })))))),
    calEl(doc, 'div', { class: 'mateu-cal-view mateu-cal-grid mateu-cal-strip', 'data-for': 'rolling' }, a.rollingCells.map((c) => calStripCellEl(doc, c))),
    calEl(doc, 'div', { class: 'mateu-cal-view mateu-cal-grid mateu-cal-strip', 'data-for': 'past' }, a.pastCells.map((c) => calStripCellEl(doc, c))),
  )
  cal.appendChild(local)
  cal.classList.add('mateu-cal-local-on')
}

// ── mounting oj-sp-calendar (DOM; the pure parts above are tested in Node) ────────
const SP_CAL_DATE_CELLS = 'td.fc-daygrid-day[data-date], td.fc-timegrid-col[data-date], th.fc-col-header-cell[data-date]'

/**
 * A month cell's accessible name (WCAG 2.5.3, label in name). FullCalendar names the cell only by
 * its date (aria-labelledby → the day link, "December 4, 2026") while the cell also SHOWS its events
 * and our day label — so what a speech-input user reads on it was not in its name. A cell that shows
 * more than its date is named by its CONTENT instead (no aria-labelledby): the day link's own name
 * comes first, then the events and the label in their order — "December 4, 2026 Deep cleaning".
 * True when the cell has such other text.
 */
export function spDayCellNamedByContent(otherTexts) {
  return (otherTexts || []).some((t) => String(t || '').trim() !== '')
}

/** Applies spDayCellNamedByContent on a month cell (idempotent; the day link stays FullCalendar's). */
function nameSpDayCell(cell) {
  if (cell.tagName !== 'TD') return
  const ref = cell.getAttribute('aria-labelledby') || cell.getAttribute('data-mateu-labelledby')
  const doc = cell.ownerDocument
  const link = ref ? doc.getElementById(ref) : null
  if (!link || !cell.contains(link)) return
  const others = []
  const walker = doc.createTreeWalker(cell, 4 /* NodeFilter.SHOW_TEXT */)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!link.contains(n)) others.push(n.nodeValue)
  if (spDayCellNamedByContent(others)) {
    if (cell.hasAttribute('aria-labelledby')) { cell.setAttribute('data-mateu-labelledby', ref); cell.removeAttribute('aria-labelledby') }
  } else if (cell.hasAttribute('data-mateu-labelledby')) {
    cell.setAttribute('aria-labelledby', ref)
    cell.removeAttribute('data-mateu-labelledby')
  }
}

/** Paints the wire's per-date tone/label on FullCalendar's cells (idempotent: the observer that
 *  calls it also sees its own changes). */
function decorateSpCalendar(el, spec) {
  for (const cell of el.querySelectorAll(SP_CAL_DATE_CELLS)) {
    const info = spec.days[cell.getAttribute('data-date')] || {}
    for (const t of Object.keys(TONES)) cell.classList.toggle('mateu-cal-sp-' + t, info.tone === t)
    cell.classList.toggle('mateu-cal-sp-clickable', !!spec.dayActionId && cell.tagName === 'TD')
    // the month cell's top row (FullCalendar lays it out row-reverse: last child = leftmost, the
    // number stays right) or the week/day column header
    const top = cell.querySelector('.fc-daygrid-day-top') || (cell.tagName === 'TH' ? cell.querySelector('.fc-scrollgrid-sync-inner') : null)
    if (!top) continue
    let label = top.querySelector('.mateu-cal-sp-label')
    if (!info.label) { if (label) label.remove(); continue }
    if (!label) {
      label = el.ownerDocument.createElement('span')
      label.className = 'mateu-cal-sp-label'
      top.appendChild(label)
    }
    if (label.textContent !== info.label) label.textContent = info.label
  }
  // after the labels: they are part of what the cell shows
  for (const cell of el.querySelectorAll(SP_CAL_DATE_CELLS)) nameSpDayCell(cell)
}

/** The host's classes: `-fixed` when nothing can move the period (no page behind the Calendar),
 *  `-nopick` when the title's date picker cannot jump (the page does not advertise
 *  goCalendarToDate) — only then is the picker switched off. */
export function spCalendarHostClassOf(spec) {
  const nav = spec && spec.nav
  return 'mateu-cal-sp' + (nav ? '' : ' mateu-cal-sp-fixed') + (nav && nav.goTo ? '' : ' mateu-cal-sp-nopick')
}

let spCalendarSeq = 0
function buildSpCalendar(doc, cal, spec, ADP) {
  const old = cal.querySelector(':scope > .mateu-cal-sp')
  if (old) old.remove()
  // a host OUTSIDE VB's knockout bindings: a JET element inside a bound page waits for a
  // binding pass that never comes for a node added later (it stays empty, 0×0)
  const host = doc.createElement('div')
  host.className = spCalendarHostClassOf(spec)
  host.setAttribute('data-oj-binding-provider', 'none')
  const el = doc.createElement('oj-sp-calendar')
  // its OWN id: Spectra keys its FullCalendar parts by the element's id, and two calendars on one
  // page without one shared them — one showed the other's events, view and period
  el.id = 'mateuSpCal' + (++spCalendarSeq)
  el.calendarEvents = new ADP(spec.events, { keyAttributes: 'id' })
  el.calendarProviders = spec.providers
  el.visibleCalendars = spec.providers.map((p) => p.name)
  el.focusDate = spec.focusDate
  el.selectedViewValue = spec.view
  el.selectionMode = 'single'
  el.readonly = true
  el.displayOptions = spec.displayOptions
  // an event: Spectra selects it → its action, with the same parameters the drawn chips send
  el.addEventListener('selectedChanged', (e) => {
    const ids = (e.detail && e.detail.value) || []
    const hit = ids.length ? spec.actions[ids[ids.length - 1]] : null
    if (!hit || !calendarSink) return
    calendarSink(hit.actionId, { _clickedEvent: { id: hit.id, title: hit.title, date: hit.date } }, surfaceAtomOf(cal))
    setTimeout(() => { el.selected = [] }, 0)
  })
  // the toolbar: with a CalendarPage behind, its ‹ › Today and views are the page's (server-side) actions
  el.addEventListener('focusDateChanged', (e) => {
    if (!e.detail || e.detail.updatedFrom !== 'internal' || !spec.nav) return
    const step = spNavActionOf(spec.nav, el.selectedViewValue || spec.view, spec.anchor, String(e.detail.value || ''))
    if (step && step.kind === 'same') return
    if (step && step.actionId && calendarSink) { calendarSink(step.actionId, step.params || {}, surfaceAtomOf(cal)); return }
    setTimeout(() => { el.focusDate = spec.focusDate }, 0)
  })
  el.addEventListener('selectedViewValueChanged', (e) => {
    if (!e.detail || e.detail.updatedFrom !== 'internal' || !spec.nav || !spec.nav.viewAction) return
    const v = e.detail.value
    if (v && v !== spec.view && spec.nav.views.includes(v) && calendarSink) calendarSink(spec.nav.viewAction, { _view: v }, surfaceAtomOf(cal))
  })
  el.addEventListener('spCalendarEventCreate', () => {
    if (spec.nav && spec.nav.create && calendarSink) calendarSink(spec.nav.create, {}, surfaceAtomOf(cal))
  })
  // a date's cell (dayActionId): FullCalendar stamps data-date on it
  const dayOf = (target) => {
    if (!spec.dayActionId || target.closest('.fc-event, .fc-more-link, .fc-daygrid-more-link, button')) return null
    const cell = target.closest('td.fc-daygrid-day[data-date], td.fc-timegrid-col[data-date]')
    return cell && el.contains(cell) ? cell.getAttribute('data-date') : null
  }
  host.addEventListener('click', (e) => {
    const date = dayOf(e.target)
    if (!date || !calendarSink) return
    e.preventDefault(); e.stopPropagation()
    calendarSink(spec.dayActionId, { _date: date }, surfaceAtomOf(cal))
  }, true)
  host.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const date = dayOf(e.target)
    if (!date || !calendarSink) return
    e.preventDefault()
    calendarSink(spec.dayActionId, { _date: date }, surfaceAtomOf(cal))
  }, true)
  let queued = false
  new MutationObserver(() => {
    if (queued) return
    queued = true
    setTimeout(() => { queued = false; decorateSpCalendar(el, spec) }, 0)
  }).observe(el, { childList: true, subtree: true })
  host.appendChild(el)
  cal.appendChild(host)
  // the drawn grid goes once Spectra has painted (oj-complete); until then (or if it never loads) it stays
  const ready = (n = 0) => {
    if (!host.isConnected) return
    if (el.classList.contains('oj-complete') && el.querySelector('.fc')) { cal.classList.add('mateu-cal-sp-on'); decorateSpCalendar(el, spec); return }
    if (n < 100) setTimeout(() => ready(n + 1), 100)
  }
  ready()
}

/** Is a Spectra calendar already mounted (or mounting) in ANOTHER calendar of the page? */
export function spCalendarElsewhere(doc, cal) {
  for (const other of Array.from(doc.querySelectorAll('.mateu-cal'))) {
    if (other !== cal && other.isConnected && other.__mateuSpCal) return true
  }
  return false
}

function mountSpCalendars(doc) {
  if (typeof MutationObserver === 'undefined' || typeof window === 'undefined' || typeof window.require !== 'function') return
  const fill = (cal) => {
    const raw = cal.getAttribute('data-cal-sp') || ''
    if (!raw || cal.__mateuSpCal === raw) return
    cal.__mateuSpCal = raw
    // ONE Spectra calendar per page: a second oj-sp-calendar draws the FIRST one's events (filtered by
    // its own providers) and the first draws none — the others keep the drawn grid, which has every view
    if (spCalendarElsewhere(doc, cal)) return
    let spec
    try { spec = JSON.parse(raw) } catch (e) { return }
    window.require(['ojs/ojarraydataprovider', 'oj-sp/calendar/loader'], (ADP) => {
      if (cal.__mateuSpCal === raw && cal.isConnected) buildSpCalendar(doc, cal, spec, ADP)
    }, () => { /* no Spectra calendar: the drawn grid stays */ })
  }
  const scan = (root) => {
    if (!root || root.nodeType !== 1) return
    if (root.matches('.mateu-cal[data-cal-sp]')) fill(root)
    for (const el of root.querySelectorAll('.mateu-cal[data-cal-sp]')) fill(el)
  }
  scan(doc.body || doc.documentElement)
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') fill(r.target)
      else for (const n of r.addedNodes) scan(n)
    }
  }).observe(doc.body || doc.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-cal-sp'] })
}
