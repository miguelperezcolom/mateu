import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agenda, anchorOf, dayA11yLabel, dayInfo, dayParameters, eventA11yLabel, eventsOn, initialView, initialViewFor, isDayActionable,
  switcherViewsFor,
  monthWeeks, parseIso, periodDates, periodTitle, switcherViews, timeRange, todayIso, type CalendarMeta,
  CALENDAR_WORD_LANGUAGES, calendarWords, drillOf, monthName, moreLabel, pastDaysOf, rollingDaysOf, stripCellHeading,
  stripEntries, viewLabel, yearMonths, STRIP_ENTRIES, WEEKDAY_INITIALS,
} from './calendar.ts';
import { applyTheme, colorWash, mix, theme } from '../theme.ts';

const meta: CalendarMeta = {
  month: '2026-10-29',
  view: 'week',
  views: ['month', 'week', 'week', 'bogus', 'list'],
  dayActionId: 'openDay',
  days: [
    { date: '2026-10-29', label: 'Avail 12', tone: 'success' },
    { date: '2026-10-30', label: 'Closed', tone: 'DANGER' },
    { date: '2026-10-31', label: 'x', tone: 'purple' },
  ],
  events: [
    { id: 'conf', title: 'Conference', date: '2026-10-28', endDate: '2026-10-30' },
    { id: 'late', title: 'Dinner', date: '2026-10-29', startTime: '20:00' },
    { id: 'early', title: 'Standup', date: '2026-10-29', startTime: '09:00', endTime: '09:15' },
    { id: 'nov', title: 'Next month', date: '2026-11-02' },
    { id: 'bad', title: 'No date', date: null },
    { id: 'inverted', title: 'Inverted', date: '2026-10-05', endDate: '2026-10-01' },
  ],
};

const anchor = anchorOf(meta);

test('views: initial defaults to month, switcher dedups and drops unknowns', () => {
  assert.equal(initialView(meta), 'week');
  assert.equal(initialView({}), 'month');
  assert.equal(initialView({ view: 'nonsense' }), 'month');
  assert.deepEqual(switcherViews(meta), ['month', 'week', 'list']);
  assert.deepEqual(switcherViews({}), []);
});

test('periods: month = the whole month, week = Monday..Sunday, day = the anchor', () => {
  const month = periodDates('month', anchor);
  assert.equal(month.length, 31);
  assert.equal(month[0], '2026-10-01');
  assert.equal(month[30], '2026-10-31');
  assert.deepEqual(periodDates('list', anchor), month);
  assert.deepEqual(periodDates('week', anchor), [
    '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01',
  ]);
  // A Sunday anchor belongs to the week that started the previous Monday.
  assert.equal(periodDates('week', parseIso('2026-11-01')!)[0], '2026-10-26');
  assert.deepEqual(periodDates('day', anchor), ['2026-10-29']);
});

test('month grid: Monday-first weeks padded with null', () => {
  const weeks = monthWeeks(anchor);
  assert.ok(weeks.every((w) => w.length === 7));
  assert.deepEqual(weeks[0], [null, null, null, '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04']);
  assert.deepEqual(weeks[weeks.length - 1], ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', null]);
});

test('events per date: multi-day spans, all-day first then by start time', () => {
  assert.deepEqual(eventsOn(meta, '2026-10-29').map((e) => e.id), ['conf', 'early', 'late']);
  assert.deepEqual(eventsOn(meta, '2026-10-28').map((e) => e.id), ['conf']);
  assert.deepEqual(eventsOn(meta, '2026-10-30').map((e) => e.id), ['conf']);
  assert.deepEqual(eventsOn(meta, '2026-10-31').map((e) => e.id), []);
  // An endDate before the date is ignored: the event is a single day.
  assert.deepEqual(eventsOn(meta, '2026-10-05').map((e) => e.id), ['inverted']);
  assert.deepEqual(eventsOn(meta, '2026-10-02').map((e) => e.id), []);
});

test('agenda: dates of the month with events, in order', () => {
  const groups = agenda(meta, anchor);
  assert.deepEqual(groups.map((g) => g.date), ['2026-10-05', '2026-10-28', '2026-10-29', '2026-10-30']);
  assert.equal(groups[2].events.length, 3);
});

test('days: label + tone, unknown tones dropped, missing dates empty', () => {
  assert.deepEqual(dayInfo(meta, '2026-10-29'), { label: 'Avail 12', tone: 'success' });
  assert.deepEqual(dayInfo(meta, '2026-10-30'), { label: 'Closed', tone: 'danger' });
  assert.deepEqual(dayInfo(meta, '2026-10-31'), { label: 'x', tone: undefined });
  assert.deepEqual(dayInfo(meta, '2026-10-01'), { label: '', tone: undefined });
});

test('day action: actionable only with a dayActionId, dispatches _date', () => {
  assert.equal(isDayActionable(meta), true);
  assert.equal(isDayActionable({ dayActionId: '  ' }), false);
  assert.deepEqual(dayParameters('2026-10-29'), { _date: '2026-10-29' });
});

test('labels: times, titles and the screen-reader text of a date cell', () => {
  assert.equal(timeRange({ startTime: '09:00', endTime: '09:15' }), '09:00–09:15');
  assert.equal(timeRange({ startTime: '20:00' }), '20:00');
  assert.equal(timeRange({}), '');
  assert.equal(periodTitle('month', anchor), 'October 2026');
  assert.equal(periodTitle('week', anchor), '26 Oct – 1 Nov 2026');
  assert.equal(periodTitle('day', anchor), 'Thu 29 October 2026');
  assert.equal(dayA11yLabel(meta, '2026-10-29'), 'Thu 29 October, Avail 12, 3 events');
  assert.equal(dayA11yLabel(meta, '2026-10-28'), 'Wed 28 October, 1 event');
  assert.equal(dayA11yLabel(meta, '2026-10-02'), 'Fri 2 October');
  assert.equal(eventA11yLabel({ title: 'Standup', startTime: '09:00', endTime: '09:15' }), 'Standup, 09:00–09:15');
});

test('a month cell does not nest the event buttons inside the day button', async () => {
  // react-native-web warned "<button> cannot be a descendant of <button>" (a press on an event
  // also opened its day): the chips are siblings of the day's own button
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./CalendarRenderer.tsx', import.meta.url), 'utf8');
  const month = source.slice(source.indexOf('const monthView'), source.indexOf('const dayHeader'));
  const start = month.indexOf('dayBox(');
  const dayBoxCall = month.slice(start, month.indexOf('))}', start));
  assert.ok(start >= 0 && dayBoxCall.length > 0, 'the month cell has a day button');
  assert.ok(!dayBoxCall.includes('eventChip('), 'no event chip inside the day button');
});

test('today is the device date as an ISO date, the cell the calendar marks', () => {
  assert.equal(todayIso(new Date(2026, 10, 8, 23, 59)), '2026-11-08');
  assert.equal(todayIso(new Date(2026, 0, 3, 0, 1)), '2026-01-03');
});

test('RN-27: a phone opens a month calendar on its agenda, the grid one tap away', () => {
  const month: CalendarMeta = { month: '2026-10-29' };
  assert.equal(initialViewFor(month, true), 'list');
  assert.equal(initialViewFor(month, false), 'month');
  assert.deepEqual(switcherViewsFor(month, true), ['month', 'list']);
  assert.deepEqual(switcherViewsFor(month, false), []);
  // a declared week/day view is kept; a switcher that already has list is not duplicated
  assert.equal(initialViewFor({ view: 'week' }, true), 'week');
  assert.deepEqual(switcherViewsFor({ views: ['month', 'list'] }, true), ['month', 'list']);
  assert.deepEqual(switcherViewsFor({ view: 'day', views: ['day', 'week'] }, true), ['day', 'week']);
});

// ── year, rolling and past views (3.4) ──────────────────────────────────────────────────────────

test('new views are accepted on the wire and in the switcher', () => {
  assert.equal(initialView({ view: 'year' }), 'year');
  assert.equal(initialView({ view: 'ROLLING' }), 'rolling');
  assert.deepEqual(switcherViews({ views: ['month', 'year', 'rolling', 'past', 'past'] }), ['month', 'year', 'rolling', 'past']);
});

test('rolling/past spans: default 30, invalid values fall back', () => {
  assert.equal(rollingDaysOf({}), 30);
  assert.equal(pastDaysOf({ pastDays: null }), 30);
  assert.equal(rollingDaysOf({ rollingDays: 14 }), 14);
  assert.equal(rollingDaysOf({ rollingDays: 0 }), 30);
  assert.equal(pastDaysOf({ pastDays: -3 }), 30);
});

test('periods: rolling starts at the anchor, past ends at it, year = Jan 1..Dec 31', () => {
  const a = parseIso('2026-03-18')!;
  const rolling = periodDates('rolling', a);
  assert.equal(rolling.length, 30);
  assert.equal(rolling[0], '2026-03-18');
  assert.equal(rolling[29], '2026-04-16');
  assert.deepEqual(periodDates('rolling', a, { rollingDays: 3 }), ['2026-03-18', '2026-03-19', '2026-03-20']);
  const past = periodDates('past', a, { pastDays: 14 });
  assert.equal(past.length, 14);
  assert.equal(past[0], '2026-03-05');
  assert.equal(past[13], '2026-03-18');
  const year = periodDates('year', a);
  assert.equal(year.length, 365);
  assert.equal(year[0], '2026-01-01');
  assert.equal(year[364], '2026-12-31');
  assert.equal(periodDates('year', parseIso('2028-07-01')!).length, 366);
});

test('year months: the 1st of each month, Monday-first mini grids', () => {
  const months = yearMonths(parseIso('2026-10-29')!);
  assert.equal(months.length, 12);
  assert.equal(months[0], '2026-01-01');
  assert.equal(months[11], '2026-12-01');
  assert.equal(monthName(months[2]), 'March');
  assert.deepEqual(WEEKDAY_INITIALS, ['M', 'T', 'W', 'T', 'F', 'S', 'S']);
  // 1 Jan 2026 is a Thursday
  assert.deepEqual(monthWeeks(parseIso(months[0])!)[0], [null, null, null, '2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04']);
});

test('titles: the year, and rolling/past ranges like the week', () => {
  const a = parseIso('2026-03-18')!;
  assert.equal(periodTitle('year', a), '2026');
  assert.equal(periodTitle('rolling', a), '18 Mar – 16 Apr 2026');
  assert.equal(periodTitle('past', a, { pastDays: 14 }), '5 Mar – 18 Mar 2026');
  assert.equal(periodTitle('rolling', parseIso('2026-12-20')!), '20 Dec – 18 Jan 2027');
  assert.equal(periodTitle('week', parseIso('2026-12-31')!), '28 Dec – 3 Jan 2027');
});

test('strip cells: short month on the first cell and on the 1st, up to 3 entries then the rest hidden', () => {
  assert.equal(stripCellHeading('2026-03-18', true), 'Wed 18 Mar');
  assert.equal(stripCellHeading('2026-03-19', false), 'Thu 19');
  assert.equal(stripCellHeading('2026-04-01', false), 'Wed 1 Apr');
  assert.equal(STRIP_ENTRIES, 3);
  const busy: CalendarMeta = {
    events: ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, title: id.toUpperCase(), date: '2026-03-18', startTime: `0${i}:00` })),
  };
  const { shown, hidden } = stripEntries(busy, '2026-03-18');
  assert.deepEqual(shown.map((e) => e.id), ['a', 'b', 'c']);
  assert.deepEqual(hidden.map((e) => e.id), ['d', 'e']);
  assert.deepEqual(stripEntries(meta, '2026-10-29').hidden, []);
});

test('drill rule: viewActionId asks the server, else a declared view, else month for a day, else nothing', () => {
  assert.deepEqual(drillOf({ viewActionId: 'switchCalendarView', views: ['year'] }, 'day', '2026-03-18'),
    { kind: 'action', actionId: 'switchCalendarView', parameters: { _view: 'day', _date: '2026-03-18' } });
  assert.deepEqual(drillOf({ views: ['year', 'day', 'month'] }, 'day', '2026-03-18'), { kind: 'local', view: 'day', date: '2026-03-18' });
  assert.deepEqual(drillOf({ views: ['year', 'month'] }, 'day', '2026-03-18'), { kind: 'local', view: 'month', date: '2026-03-18' });
  assert.deepEqual(drillOf({ views: ['year', 'month'] }, 'month', '2026-03-01'), { kind: 'local', view: 'month', date: '2026-03-01' });
  assert.equal(drillOf({ views: ['year', 'rolling'] }, 'day', '2026-03-18'), null);
  assert.equal(drillOf({ view: 'year' }, 'month', '2026-03-01'), null);
  assert.equal(drillOf({ viewActionId: '  ', views: ['year'] }, 'month', '2026-03-01'), null);
});

test('switcher labels in the chrome languages, with the span count', () => {
  assert.equal(viewLabel('month'), 'Month');
  assert.equal(viewLabel('year'), 'Year');
  assert.equal(viewLabel('rolling'), 'Next 30 days');
  assert.equal(viewLabel('past', { pastDays: 14 }), 'Past 14 days');
  assert.equal(viewLabel('rolling', { rollingDays: 7 }, 'es-ES'), 'Próximos 7 días');
  assert.equal(viewLabel('past', {}, 'fr'), '30 derniers jours');
  assert.equal(viewLabel('year', {}, 'de'), 'Jahr');
  assert.equal(viewLabel('past', { pastDays: 5 }, 'pt-BR'), 'Últimos 5 dias');
  assert.equal(viewLabel('rolling', {}, 'it'), 'Prossimi 30 giorni');
  assert.equal(viewLabel('year', {}, 'ja'), 'Year');
  assert.equal(moreLabel(2), '+2 more');
  assert.equal(moreLabel(4, 'de'), '+4 weitere');
  const keys = Object.keys(calendarWords('en')).sort();
  for (const lang of CALENDAR_WORD_LANGUAGES) assert.deepEqual(Object.keys(calendarWords(lang)).sort(), keys, lang);
});

test('the year view does not fire dayActionId: its day cells only drill down', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./CalendarRenderer.tsx', import.meta.url), 'utf8');
  const year = source.slice(source.indexOf('const yearView'), source.indexOf('const stripCell'));
  assert.ok(year.length > 0);
  assert.ok(!year.includes('pressDay') && !year.includes('dayBox('), 'no day action in the year view');
});

test("an event's colour is a soft wash over the surface, in any CSS form, in both schemes", () => {
  for (const scheme of ['light', 'dark'] as const) {
    applyTheme(scheme);
    const red = mix(theme.surface, '#FF0000', 0.17);
    for (const c of ['#ff0000', '#f00', 'red', 'rgb(255, 0, 0)', 'hsl(0, 100%, 50%)']) assert.equal(colorWash(c), red, c);
    const plain = mix(theme.surface, theme.primary, 0.17);
    for (const c of [undefined, null, '', 'var(--x)', 'nonsense', 'transparent']) assert.equal(colorWash(c), plain, String(c));
  }
  applyTheme('light');
});
