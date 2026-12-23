/**
 * Calendars (wire type `Calendar`): the pure half of the renderer. Same contract as the web ones:
 *
 *  - `month` is the ANCHOR date; `view` (month | week | day | list | year | rolling | past, default
 *    month) picks the period: month and list = the anchor's month (list = the agenda: only the dates
 *    with events, in order), week = Monday..Sunday around the anchor, day = the anchor itself,
 *    year = the anchor's year as 12 mini-months, rolling = `rollingDays` (default 30) days STARTING
 *    at the anchor, past = `pastDays` (default 30) days ENDING at it;
 *  - `views` with more than one entry = a client-side switcher (no server round trip);
 *  - an event spans `date`..`endDate` (inclusive) and shows on every day of that span; within a day
 *    the all-day events come first, then by `startTime`;
 *  - `days` put a `label` and a `tone` (info, success, warning, danger, neutral) in a date's cell;
 *  - `dayActionId` makes the date cells actionable: they dispatch it with `{ _date: "YYYY-MM-DD" }`
 *    (not in the year view, whose days drill down instead);
 *  - a drill-down (a year view's day or month, a strip's "+N more") goes to the server when
 *    `viewActionId` is set (`{ _view, _date }`), else switches the view locally (see `drillOf`).
 *
 * Dates are handled as ISO strings and computed in UTC, so the device time zone never shifts a day.
 * Pure logic (no react-native import) so it runs under `node --test`.
 */
import { chromeLanguageOf, type ChromeLanguage } from '../core/chromeLanguage.ts';

export type CalendarView = 'month' | 'week' | 'day' | 'list' | 'year' | 'rolling' | 'past';
export type Tone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface CalendarEventMeta {
  id?: string | null; title?: string | null; date?: string | null; endDate?: string | null;
  startTime?: string | null; endTime?: string | null; color?: string | null; actionId?: string | null;
}
export interface CalendarDayMeta { date?: string | null; label?: string | null; tone?: string | null }
export interface CalendarMeta {
  month?: string | null;
  events?: CalendarEventMeta[] | null;
  view?: string | null;
  views?: string[] | null;
  days?: CalendarDayMeta[] | null;
  dayActionId?: string | null;
  /** Length of the `rolling` view (days starting at the anchor); absent → 30. */
  rollingDays?: number | null;
  /** Length of the `past` view (days ending at the anchor); absent → 30. */
  pastDays?: number | null;
  /** When set, a drill-down dispatches this action with `{ _view, _date }` instead of switching locally. */
  viewActionId?: string | null;
}

const VIEWS: readonly CalendarView[] = ['month', 'week', 'day', 'list', 'year', 'rolling', 'past'];
export const DEFAULT_SPAN_DAYS = 30;

/** The lengths of the rolling and past views. */
export interface SpanOptions { rollingDays?: number | null; pastDays?: number | null }

const spanOf = (n: number | null | undefined): number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 1 ? Math.floor(n) : DEFAULT_SPAN_DAYS;
export const rollingDaysOf = (o: SpanOptions | null | undefined): number => spanOf(o?.rollingDays);
export const pastDaysOf = (o: SpanOptions | null | undefined): number => spanOf(o?.pastDays);
const TONES: ReadonlySet<string> = new Set(['info', 'success', 'warning', 'danger', 'neutral']);
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const ISO = /^(\d{4})-(\d{2})-(\d{2})/;

/** The UTC midnight of an ISO date (anything after the date part is ignored); undefined if unparseable. */
export const parseIso = (s: string | null | undefined): Date | undefined => {
  const m = ISO.exec((s ?? '').trim());
  if (!m) return undefined;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return isNaN(d.getTime()) ? undefined : d;
};

const pad = (n: number) => String(n).padStart(2, '0');
export const toIso = (d: Date): string => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Today's date on the device, as the wire's ISO date (the calendar marks that cell itself). */
export const todayIso = (now: Date = new Date()): string =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

/** The anchor date: the wire's `month`, else today. */
export const anchorOf = (meta: CalendarMeta, today: Date = new Date()): Date =>
  parseIso(meta.month) ?? new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));

const normView = (v: string | null | undefined): CalendarView | undefined => {
  const t = (v ?? '').trim().toLowerCase();
  return (VIEWS as readonly string[]).includes(t) ? (t as CalendarView) : undefined;
};

/** The initial view: the wire's `view`, default month. */
export const initialView = (meta: CalendarMeta): CalendarView => normView(meta.view) ?? 'month';

/** The views offered by the switcher, deduplicated in wire order; the switcher shows when > 1. */
export const switcherViews = (meta: CalendarMeta): CalendarView[] => {
  const out: CalendarView[] = [];
  for (const v of meta.views ?? []) {
    const n = normView(v);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
};

/**
 * A phone (compact width) opens a MONTH calendar on its agenda instead: seven columns of a 390dp
 * screen leave ~50dp a day, and event titles came out as "Sprin…" (UX review RN-27, NN/g mobile).
 * The grid stays one tap away — the switcher offers it beside the list.
 */
export const initialViewFor = (meta: CalendarMeta, phone: boolean): CalendarView => {
  const view = initialView(meta);
  return phone && view === 'month' ? 'list' : view;
};

/** The switcher on a phone: the wire's views, plus the agenda/month pair when the month grid is offered. */
export const switcherViewsFor = (meta: CalendarMeta, phone: boolean): CalendarView[] => {
  const views = switcherViews(meta);
  if (!phone) return views;
  const offersMonth = views.includes('month') || (views.length === 0 && initialView(meta) === 'month');
  if (!offersMonth) return views;
  const out = views.length === 0 ? ['month' as CalendarView] : [...views];
  if (!out.includes('list')) out.push('list');
  return out;
};

export interface CalendarWords {
  month: string; week: string; day: string; list: string; year: string;
  /** "Next {count} days" */ rolling: string;
  /** "Past {count} days" */ past: string;
  /** "+{count} more" */ more: string;
}

/** The calendar's own words in the six chrome languages (the web chrome catalogue's calendar* keys). */
const WORDS: Record<ChromeLanguage, CalendarWords> = {
  en: { month: 'Month', week: 'Week', day: 'Day', list: 'List', year: 'Year', rolling: 'Next {count} days', past: 'Past {count} days', more: '+{count} more' },
  es: { month: 'Mes', week: 'Semana', day: 'Día', list: 'Lista', year: 'Año', rolling: 'Próximos {count} días', past: 'Últimos {count} días', more: '+{count} más' },
  fr: { month: 'Mois', week: 'Semaine', day: 'Jour', list: 'Liste', year: 'Année', rolling: '{count} prochains jours', past: '{count} derniers jours', more: '+{count} de plus' },
  de: { month: 'Monat', week: 'Woche', day: 'Tag', list: 'Liste', year: 'Jahr', rolling: 'Nächste {count} Tage', past: 'Letzte {count} Tage', more: '+{count} weitere' },
  pt: { month: 'Mês', week: 'Semana', day: 'Dia', list: 'Lista', year: 'Ano', rolling: 'Próximos {count} dias', past: 'Últimos {count} dias', more: '+{count} mais' },
  it: { month: 'Mese', week: 'Settimana', day: 'Giorno', list: 'Elenco', year: 'Anno', rolling: 'Prossimi {count} giorni', past: 'Ultimi {count} giorni', more: '+{count} altri' },
};

export const calendarWords = (locale?: string | null): CalendarWords => WORDS[chromeLanguageOf(locale)];
export const CALENDAR_WORD_LANGUAGES = Object.keys(WORDS) as ChromeLanguage[];

const withCount = (text: string, count: number) => text.replace('{count}', String(count));

/** The switcher's label of a view: "Month", "Year", "Next 30 days", "Past 14 days" — in the locale's chrome language. */
export const viewLabel = (view: CalendarView, opts: SpanOptions = {}, locale?: string | null): string => {
  const w = calendarWords(locale);
  if (view === 'rolling') return withCount(w.rolling, rollingDaysOf(opts));
  if (view === 'past') return withCount(w.past, pastDaysOf(opts));
  return w[view];
};

/** "+2 more" */
export const moreLabel = (count: number, locale?: string | null): string => withCount(calendarWords(locale).more, count);

/**
 * The dates a view covers, in order: the anchor's month (month, list), its Monday-to-Sunday week,
 * the anchor (day), its year (year), anchor..anchor+rollingDays-1 (rolling) or
 * anchor-(pastDays-1)..anchor (past).
 */
export const periodDates = (view: CalendarView, anchor: Date, opts: SpanOptions = {}): string[] => {
  if (view === 'day') return [toIso(anchor)];
  if (view === 'rolling') return Array.from({ length: rollingDaysOf(opts) }, (_, i) => toIso(addDays(anchor, i)));
  if (view === 'past') {
    const n = pastDaysOf(opts);
    return Array.from({ length: n }, (_, i) => toIso(addDays(anchor, i - (n - 1))));
  }
  if (view === 'year') {
    const out: string[] = [];
    const y = anchor.getUTCFullYear();
    for (let d = new Date(Date.UTC(y, 0, 1)); d.getUTCFullYear() === y; d = addDays(d, 1)) out.push(toIso(d));
    return out;
  }
  if (view === 'week') {
    const monday = addDays(anchor, -((anchor.getUTCDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => toIso(addDays(monday, i)));
  }
  const first = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
  const out: string[] = [];
  for (let d = first; d.getUTCMonth() === first.getUTCMonth(); d = addDays(d, 1)) out.push(toIso(d));
  return out;
};

/** The month grid: weeks of 7 Monday-first slots, `null` for the padding before day 1 and after the last day. */
export const monthWeeks = (anchor: Date): (string | null)[][] => {
  const dates = periodDates('month', anchor);
  const lead = (parseIso(dates[0])!.getUTCDay() + 6) % 7;
  const slots: (string | null)[] = [...Array<null>(lead).fill(null), ...dates];
  while (slots.length % 7) slots.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < slots.length; i += 7) weeks.push(slots.slice(i, i + 7));
  return weeks;
};

/** The year view's months: the 1st of each month of the anchor's year, as ISO dates. */
export const yearMonths = (anchor: Date): string[] =>
  Array.from({ length: 12 }, (_, i) => toIso(new Date(Date.UTC(anchor.getUTCFullYear(), i, 1))));

/** "January" for a date in January. */
export const monthName = (date: string): string => {
  const d = parseIso(date);
  return d ? MONTHS[d.getUTCMonth()] : '';
};

/** The year view's Monday-first weekday initials. */
export const WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The heading of a rolling/past cell: "Wed 18 Mar" on the first cell and on the 1st of a month, "Thu 19" otherwise. */
export const stripCellHeading = (date: string, first: boolean): string => {
  const d = parseIso(date);
  if (!d) return date;
  const base = `${DOW[d.getUTCDay()]} ${d.getUTCDate()}`;
  return first || d.getUTCDate() === 1 ? `${base} ${MONTHS[d.getUTCMonth()].slice(0, 3)}` : base;
};

/** How many entries a rolling/past cell lists before "+N more". */
export const STRIP_ENTRIES = 3;

/** A rolling/past cell's entries: the first `STRIP_ENTRIES` shown, the rest hidden behind "+N more". */
export const stripEntries = (meta: CalendarMeta, date: string): { shown: CalendarEventMeta[]; hidden: CalendarEventMeta[] } => {
  const all = eventsOn(meta, date);
  return { shown: all.slice(0, STRIP_ENTRIES), hidden: all.slice(STRIP_ENTRIES) };
};

/** What a drill-down does: ask the server (viewActionId), switch locally, or nothing. */
export type Drill =
  | { kind: 'action'; actionId: string; parameters: { _view: CalendarView; _date: string } }
  | { kind: 'local'; view: CalendarView; date: string };

/**
 * The drill rule (a year view's day → `day`, its month name → `month`, a strip's "+N more" → `day`):
 * with `viewActionId` the server decides (`{ _view: target, _date }`); else the target view when the
 * calendar declares it, else `month` for a `day` target when declared; else no drill (null — the
 * element is not clickable).
 */
export const drillOf = (meta: CalendarMeta, target: 'day' | 'month', date: string): Drill | null => {
  const actionId = (meta.viewActionId ?? '').trim();
  if (actionId) return { kind: 'action', actionId, parameters: { _view: target, _date: date } };
  const views = switcherViews(meta);
  if (views.includes(target)) return { kind: 'local', view: target, date };
  if (target === 'day' && views.includes('month')) return { kind: 'local', view: 'month', date };
  return null;
};

/** The events on a date — multi-day ones on every day of their span —, all-day first, then by start time. */
export const eventsOn = (meta: CalendarMeta, date: string): CalendarEventMeta[] =>
  (meta.events ?? [])
    .filter((e) => {
      const start = parseIso(e.date);
      if (!start) return false;
      const end = parseIso(e.endDate);
      const from = toIso(start);
      const to = end && end >= start ? toIso(end) : from;
      return from <= date && date <= to;
    })
    .map((e, i) => ({ e, i }))
    .sort((a, b) => {
      const ta = (a.e.startTime ?? '').trim();
      const tb = (b.e.startTime ?? '').trim();
      if (ta !== tb) return ta < tb ? -1 : 1; // '' (all-day) sorts first
      return a.i - b.i;
    })
    .map(({ e }) => e);

export interface AgendaGroup { date: string; events: CalendarEventMeta[] }

/** The list view: the dates of the anchor's month that have events, in order, each with its events. */
export const agenda = (meta: CalendarMeta, anchor: Date): AgendaGroup[] =>
  periodDates('list', anchor)
    .map((date) => ({ date, events: eventsOn(meta, date) }))
    .filter((g) => g.events.length > 0);

export interface DayInfo { label: string; tone: Tone | undefined }

/** What the wire puts IN a date's cell: its label and tone (unknown tones are ignored). */
export const dayInfo = (meta: CalendarMeta, date: string): DayInfo => {
  const d = (meta.days ?? []).find((x) => {
    const p = parseIso(x.date);
    return !!p && toIso(p) === date;
  });
  const t = (d?.tone ?? '').trim().toLowerCase();
  return { label: (d?.label ?? '').trim(), tone: TONES.has(t) ? (t as Tone) : undefined };
};

export const isDayActionable = (meta: CalendarMeta): boolean => !!(meta.dayActionId ?? '').trim();

/** The parameters a date cell dispatches `dayActionId` with. */
export const dayParameters = (date: string): { _date: string } => ({ _date: date });

/** "09:00–10:30", "09:00", or '' for an all-day event. */
export const timeRange = (e: CalendarEventMeta): string => {
  const s = (e.startTime ?? '').trim();
  const t = (e.endTime ?? '').trim();
  return s && t ? `${s}–${t}` : s || t;
};

/** "Thu 29 October". */
export const dateLabel = (date: string): string => {
  const d = parseIso(date);
  return d ? `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` : date;
};

export const weekdayShort = (date: string): string => {
  const d = parseIso(date);
  return d ? DOW[d.getUTCDay()] : '';
};

export const dayOfMonth = (date: string): number => parseIso(date)?.getUTCDate() ?? 0;

/** Monday-first weekday headers of the month grid. */
export const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * The heading of the period a view shows: "October 2026", "26 Oct – 1 Nov 2026", "Thu 29 October 2026",
 * "2026" (year), "18 Mar – 16 Apr 2026" (rolling, past).
 */
export const periodTitle = (view: CalendarView, anchor: Date, opts: SpanOptions = {}): string => {
  if (view === 'day') return `${dateLabel(toIso(anchor))} ${anchor.getUTCFullYear()}`;
  if (view === 'year') return String(anchor.getUTCFullYear());
  if (view === 'week' || view === 'rolling' || view === 'past') {
    const dates = periodDates(view, anchor, opts);
    const a = parseIso(dates[0])!;
    const b = parseIso(dates[dates.length - 1])!;
    const short = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`;
    return `${short(a)} – ${short(b)} ${b.getUTCFullYear()}`;
  }
  return `${MONTHS[anchor.getUTCMonth()]} ${anchor.getUTCFullYear()}`;
};

const eventsCount = (n: number) => (n === 1 ? '1 event' : `${n} events`);

/** What a screen reader says for a date cell: "Thu 29 October, Avail 12, 1 event". */
export const dayA11yLabel = (meta: CalendarMeta, date: string): string => {
  const parts = [dateLabel(date)];
  const { label } = dayInfo(meta, date);
  if (label) parts.push(label);
  const n = eventsOn(meta, date).length;
  if (n > 0) parts.push(eventsCount(n));
  return parts.join(', ');
};

/** What a screen reader says for an event: "Board meeting, 09:00–10:30". */
export const eventA11yLabel = (e: CalendarEventMeta): string =>
  [(e.title ?? '').trim(), timeRange(e)].filter(Boolean).join(', ');
