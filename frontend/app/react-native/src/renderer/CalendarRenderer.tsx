import React from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { TouchableOpacity } from '../ui/Touchable';
import { Text } from '../ui/Text';
import { useViewController } from './MateuViewHost';
import { theme, themed } from '../theme';
import { buttonA11y } from '../a11y/a11y';
import { isPhoneWidth } from '../core/phoneLayout';
import { uiLocale } from '../core/money';
import {
  agenda, anchorOf, dayA11yLabel, dayInfo, dayOfMonth, dayParameters, drillOf, eventA11yLabel, eventsOn, initialViewFor,
  isDayActionable, monthName, monthWeeks, moreLabel, parseIso, periodDates, periodTitle, stripCellHeading, stripEntries,
  switcherViewsFor, timeRange, todayIso, viewLabel, weekdayShort, yearMonths, WEEKDAY_HEADERS, WEEKDAY_INITIALS,
  type CalendarEventMeta, type CalendarMeta, type CalendarView, type Tone,
} from './calendar';

// read when drawn: `theme` changes with the scheme, and a table built at import stayed light in dark mode
const toneBg = (tone: Tone): string => ({
  info: theme.infoBg, success: theme.successBg, warning: theme.warningBg, danger: theme.dangerBg, neutral: theme.background,
})[tone];
const toneInk = (tone: Tone): string => ({
  info: theme.info, success: theme.success, warning: theme.warning, danger: theme.danger, neutral: theme.muted,
})[tone];

const WEEK_COL_W = 128;
const MONTH_CELL_EVENTS = 2;

/**
 * Calendar (wire `Calendar`): month grid, Monday-to-Sunday week (a horizontal strip of 7 day
 * columns), single day, the month's agenda (list), the year (12 mini-months) or a rolling/past
 * span of days (7 columns from the first date; one row per date on a phone). The view switcher
 * (when `views` offers more than one) is client-side state; a new calendar from the server resets
 * it to the wire's `view`. Periods, spans, tones and the screen-reader texts live in `calendar.ts`.
 *
 * With a `dayActionId` the date cells/headers are buttons dispatching it with `{ _date }`, exactly
 * like a Button with parameters (not in the year view); an event with an `actionId` is a button of
 * its own. A drill-down (year day/month, "+N more") follows `drillOf`: `viewActionId` → that action
 * with `{ _view, _date }`, else a local switch that also moves a local anchor (reset by the server).
 */
export function CalendarRenderer({ component }: { component: unknown }) {
  const controller = useViewController();
  const metadata = ((component as Record<string, unknown>)?.['metadata'] as Record<string, unknown>) ?? {};
  const meta = metadata as CalendarMeta;
  const phone = isPhoneWidth(useWindowDimensions().width);
  const width = useWindowDimensions().width;
  const [view, setView] = React.useState<CalendarView>(() => initialViewFor(meta, phone));
  React.useEffect(() => { setView(initialViewFor(meta, phone)); }, [metadata, phone]); // eslint-disable-line react-hooks/exhaustive-deps
  // a local drill-down moves the anchor here; the server's next calendar resets it
  const [localAnchor, setLocalAnchor] = React.useState<string | null>(null);
  React.useEffect(() => { setLocalAnchor(null); }, [meta.month]);

  const anchor = (localAnchor && parseIso(localAnchor)) || anchorOf(meta);
  const locale = uiLocale();
  const span = { rollingDays: meta.rollingDays, pastDays: meta.pastDays };
  /** The drill-down's press handler, or undefined when there is nowhere to drill to. */
  const drillFor = (target: 'day' | 'month', date: string): (() => void) | undefined => {
    const d = drillOf(meta, target, date);
    if (!d) return undefined;
    return d.kind === 'action'
      ? () => void controller.runAction(d.actionId, { ...d.parameters })
      : () => { setLocalAnchor(d.date); setView(d.view); };
  };
  const today = todayIso();
  // today's number in a filled accent circle, like the web and Redwood calendars
  const dayNumber = (date: string, style: object) => (
    <View style={date === today ? styles.todayBadge : null}>
      <Text style={[style, date === today && styles.todayNumber]}>{dayOfMonth(date)}</Text>
    </View>
  );
  const views = switcherViewsFor(meta, phone);
  const dayActionable = isDayActionable(meta);
  const pressDay = (date: string) => void controller.runAction(meta.dayActionId!, { ...dayParameters(date) });

  /** A date-bearing box: a button when the day is actionable, else a plain view still named for screen readers. */
  const dayBox = (date: string, style: object | null, children: React.ReactNode, key?: string) =>
    dayActionable ? (
      <TouchableOpacity key={key} {...buttonA11y({ label: dayA11yLabel(meta, date) })} style={style} onPress={() => pressDay(date)}>
        {children}
      </TouchableOpacity>
    ) : (
      <View key={key} accessible accessibilityLabel={dayA11yLabel(meta, date)} style={style}>{children}</View>
    );

  const toneStyle = (date: string) => {
    const { tone } = dayInfo(meta, date);
    return tone ? { backgroundColor: toneBg(tone) } : null;
  };

  const dayLabel = (date: string) => {
    const { label, tone } = dayInfo(meta, date);
    return label ? (
      <Text numberOfLines={1} style={[styles.dayLabel, { color: tone ? toneInk(tone) : theme.muted }]}>{label}</Text>
    ) : null;
  };

  const eventChip = (e: CalendarEventMeta, key: string, compact = false) => {
    const time = timeRange(e);
    const body = (
      <View style={[styles.chip, compact && styles.chipCompact, { borderLeftColor: e.color ?? theme.primary }]}>
        {!compact && !!time && <Text style={styles.chipTime}>{time}</Text>}
        <Text numberOfLines={compact ? 1 : 2} style={[styles.chipTitle, compact && styles.chipTitleCompact]}>{e.title ?? ''}</Text>
      </View>
    );
    return e.actionId ? (
      <TouchableOpacity key={key} {...buttonA11y({ label: eventA11yLabel(e) })} onPress={() => void controller.runAction(e.actionId!, { _clickedEvent: e })}>
        {body}
      </TouchableOpacity>
    ) : (
      <View key={key} accessible accessibilityLabel={eventA11yLabel(e)}>{body}</View>
    );
  };

  const monthView = () => (
    <View style={styles.month}>
      <View style={styles.weekRow}>
        {WEEKDAY_HEADERS.map((d) => <Text key={d} style={styles.weekdayHeader}>{d}</Text>)}
      </View>
      {monthWeeks(anchor).map((week, w) => (
        <View key={w} style={styles.weekRow}>
          {week.map((date, i) => {
            if (!date) return <View key={i} style={[styles.monthCell, styles.monthCellEmpty]} />;
            const events = eventsOn(meta, date);
            // the day's own button holds only its number and label; the event chips (buttons too)
            // are its SIBLINGS — a button inside a button is invalid (react-native-web warned) and
            // a press on a chip also opened the day
            return (
              <View key={date} style={[styles.monthCell, toneStyle(date)]}>
                {dayBox(date, null, (
                  <>
                    {dayNumber(date, styles.dayNumber)}
                    {dayLabel(date)}
                  </>
                ))}
                {events.slice(0, MONTH_CELL_EVENTS).map((e, j) => eventChip(e, `${e.id ?? j}`, true))}
                {events.length > MONTH_CELL_EVENTS && (
                  <Text style={styles.more}>+{events.length - MONTH_CELL_EVENTS}</Text>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );

  const dayHeader = (date: string) => dayBox(date, [styles.dayHeader, toneStyle(date)], (
    <>
      <Text style={styles.dayHeaderDow}>{weekdayShort(date)}</Text>
      {dayNumber(date, styles.dayHeaderNumber)}
      {dayLabel(date)}
    </>
  ));

  const weekView = () => (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View style={styles.weekStrip}>
        {periodDates('week', anchor).map((date) => (
          <View key={date} style={styles.weekCol}>
            {dayHeader(date)}
            {eventsOn(meta, date).map((e, j) => eventChip(e, `${e.id ?? j}`))}
          </View>
        ))}
      </View>
    </ScrollView>
  );

  const dayView = () => {
    const date = periodDates('day', anchor)[0];
    const events = eventsOn(meta, date);
    return (
      <View style={styles.dayView}>
        {dayHeader(date)}
        {events.length ? events.map((e, j) => eventChip(e, `${e.id ?? j}`)) : <Text style={styles.empty}>No events</Text>}
      </View>
    );
  };

  const listView = () => {
    const groups = agenda(meta, anchor);
    if (!groups.length) return <Text style={styles.empty}>No events</Text>;
    return (
      <View style={styles.agenda}>
        {groups.map((g) => (
          <View key={g.date} style={styles.agendaRow}>
            {dayBox(g.date, [styles.agendaDate, toneStyle(g.date)], (
              <>
                <Text style={styles.dayHeaderNumber}>{dayOfMonth(g.date)}</Text>
                <Text style={styles.dayHeaderDow}>{weekdayShort(g.date)}</Text>
              </>
            ))}
            <View style={styles.agendaEvents}>
              {dayLabel(g.date)}
              {g.events.map((e, j) => eventChip(e, `${e.id ?? j}`))}
            </View>
          </View>
        ))}
      </View>
    );
  };

  const yearCols = phone ? 2 : width >= 1000 ? 4 : 3;
  const yearView = () => (
    <View style={styles.yearGrid}>
      {yearMonths(anchor).map((first) => {
        const openMonth = drillFor('month', first);
        const name = monthName(first);
        return (
          <View key={first} style={[styles.miniMonth, { width: `${100 / yearCols - 2}%` as `${number}%` }]}>
            {openMonth ? (
              <TouchableOpacity {...buttonA11y({ label: name })} onPress={openMonth}>
                <Text style={[styles.miniMonthName, styles.miniMonthLink]}>{name}</Text>
              </TouchableOpacity>
            ) : <Text accessibilityRole="header" style={styles.miniMonthName}>{name}</Text>}
            <View style={styles.weekRow}>
              {WEEKDAY_INITIALS.map((d, i) => <Text key={i} style={styles.miniInitial}>{d}</Text>)}
            </View>
            {monthWeeks(parseIso(first)!).map((week, w) => (
              <View key={w} style={styles.weekRow}>
                {week.map((date, i) => {
                  if (!date) return <View key={i} style={styles.miniDay} />;
                  const busy = eventsOn(meta, date).length > 0;
                  const isToday = date === today;
                  const cellStyle = [styles.miniDay, toneStyle(date), isToday && styles.miniToday];
                  const num = (
                    <Text style={[styles.miniNumber, busy && styles.miniBusy, isToday && styles.todayNumber]}>{dayOfMonth(date)}</Text>
                  );
                  const open = drillFor('day', date);
                  return open ? (
                    <TouchableOpacity key={date} {...buttonA11y({ label: dayA11yLabel(meta, date) })} style={cellStyle} onPress={open}>
                      {num}{busy && <View style={[styles.miniDot, isToday && styles.miniDotToday]} />}
                    </TouchableOpacity>
                  ) : (
                    <View key={date} accessible accessibilityLabel={dayA11yLabel(meta, date)} style={cellStyle}>
                      {num}{busy && <View style={[styles.miniDot, isToday && styles.miniDotToday]} />}
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );

  /** One rolling/past date: heading (the day's button), label, up to 3 entries, then "+N more". */
  const stripCell = (date: string, first: boolean, style: object) => {
    const { shown, hidden } = stripEntries(meta, date);
    const more = hidden.length ? moreLabel(hidden.length, locale) : '';
    const moreA11y = hidden.length ? `${more}: ${hidden.map((e) => e.title ?? '').join(', ')}` : '';
    const openDay = hidden.length ? drillFor('day', date) : undefined;
    return (
      <View key={date} style={[style, toneStyle(date)]}>
        {dayBox(date, styles.stripHead, (
          <View style={date === today ? styles.todayBadge : null}>
            <Text style={[styles.stripHeading, date === today && styles.todayNumber]}>{stripCellHeading(date, first)}</Text>
          </View>
        ))}
        {dayLabel(date)}
        {shown.map((e, j) => eventChip(e, `${e.id ?? j}`, true))}
        {!!hidden.length && (openDay ? (
          <TouchableOpacity {...buttonA11y({ label: moreA11y })} onPress={openDay}>
            <Text style={[styles.more, styles.miniMonthLink]}>{more}</Text>
          </TouchableOpacity>
        ) : <Text accessibilityLabel={moreA11y} style={styles.more}>{more}</Text>)}
      </View>
    );
  };

  const stripView = (v: 'rolling' | 'past') => {
    const dates = periodDates(v, anchor, span);
    if (phone) return <View style={styles.stripList}>{dates.map((d, i) => stripCell(d, i === 0, styles.stripRow))}</View>;
    const rows: string[][] = [];
    for (let i = 0; i < dates.length; i += 7) rows.push(dates.slice(i, i + 7));
    return (
      <View style={styles.month}>
        {rows.map((row, r) => (
          <View key={r} style={styles.weekRow}>
            {row.map((d, i) => stripCell(d, r === 0 && i === 0, styles.monthCell))}
            {Array.from({ length: 7 - row.length }, (_, i) => <View key={`pad${i}`} style={[styles.monthCell, styles.monthCellEmpty]} />)}
          </View>
        ))}
      </View>
    );
  };

  const body = () => {
    switch (view) {
      case 'month': return monthView();
      case 'week': return weekView();
      case 'day': return dayView();
      case 'year': return yearView();
      case 'rolling': case 'past': return stripView(view);
      default: return listView();
    }
  };

  return (
    <View style={styles.calendar}>
      <View style={styles.toolbar}>
        <Text accessibilityRole="header" style={styles.title}>{periodTitle(view, anchor, span)}</Text>
        {views.length > 1 && (
          <View style={styles.switcher} accessibilityRole="tablist">
            {views.map((v) => (
              <TouchableOpacity
                key={v}
                {...buttonA11y({ role: 'tab', selected: v === view, label: `${viewLabel(v, span, locale)} view` })}
                style={[styles.segment, v === view && styles.segmentActive]}
                onPress={() => setView(v)}
              >
                <Text style={[styles.segmentText, v === view && styles.segmentTextActive]}>{viewLabel(v, span, locale)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
      {body()}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  calendar: { gap: 8 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  title: { fontWeight: '700', fontSize: 16, color: theme.ink },
  switcher: { flexDirection: 'row', borderWidth: 1, borderColor: theme.border, borderRadius: theme.radiusSm, overflow: 'hidden' },
  segment: { paddingHorizontal: 10, paddingVertical: 5, backgroundColor: theme.white },
  segmentActive: { backgroundColor: theme.primary },
  segmentText: { fontSize: 12, fontWeight: '600', color: theme.ink },
  segmentTextActive: { color: theme.onPrimary },
  // month
  month: { borderWidth: 1, borderColor: theme.divider, borderRadius: theme.radiusSm, overflow: 'hidden' },
  weekRow: { flexDirection: 'row' },
  weekdayHeader: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '600', color: theme.muted, paddingVertical: 4 },
  monthCell: { flex: 1, minHeight: 58, padding: 3, borderTopWidth: 1, borderLeftWidth: 1, borderColor: theme.divider, gap: 2 },
  monthCellEmpty: { backgroundColor: theme.background },
  dayNumber: { fontSize: 12, fontWeight: '700', color: theme.ink },
  dayLabel: { fontSize: 11, fontWeight: '600' },
  todayBadge: {
    alignSelf: 'flex-start', minWidth: 22, paddingHorizontal: 4, borderRadius: 11,
    backgroundColor: theme.primary, alignItems: 'center',
  },
  todayNumber: { color: theme.onPrimary },
  more: { fontSize: 11, color: theme.muted },
  // day headers (week, day, list)
  dayHeader: { padding: 6, borderRadius: theme.radiusSm, borderWidth: 1, borderColor: theme.divider, alignItems: 'flex-start' },
  dayHeaderDow: { fontSize: 11, color: theme.muted, textTransform: 'uppercase' },
  dayHeaderNumber: { fontSize: 16, fontWeight: '700', color: theme.ink },
  // week
  weekStrip: { flexDirection: 'row', gap: 6 },
  weekCol: { width: WEEK_COL_W, gap: 4 },
  // day
  dayView: { gap: 6 },
  // list
  agenda: { gap: 10 },
  agendaRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  agendaDate: { width: 48, alignItems: 'center', paddingVertical: 4, borderRadius: theme.radiusSm },
  agendaEvents: { flex: 1, gap: 4 },
  // events
  chip: { borderLeftWidth: 3, backgroundColor: theme.background, borderRadius: theme.radiusSm, paddingHorizontal: 8, paddingVertical: 6 },
  chipCompact: { paddingHorizontal: 3, paddingVertical: 1, borderLeftWidth: 2 },
  chipTime: { fontSize: 11, color: theme.muted },
  chipTitle: { fontWeight: '600', color: theme.ink },
  chipTitleCompact: { fontSize: 11, fontWeight: '500' },
  empty: { color: theme.faint, fontStyle: 'italic' },
  // year
  yearGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'flex-start' },
  miniMonth: { minWidth: 150, gap: 2 },
  miniMonthName: { fontWeight: '700', fontSize: 13, color: theme.ink, paddingVertical: 2 },
  miniMonthLink: { color: theme.primary },
  miniInitial: { flex: 1, textAlign: 'center', fontSize: 10, fontWeight: '600', color: theme.muted },
  miniDay: { flex: 1, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 4 },
  miniToday: { backgroundColor: theme.primary },
  miniNumber: { fontSize: 11, color: theme.ink },
  miniBusy: { fontWeight: '800' },
  miniDotToday: { backgroundColor: theme.onPrimary },
  miniDot: { position: 'absolute', bottom: 1, width: 4, height: 4, borderRadius: 2, backgroundColor: theme.primary },
  // rolling / past
  stripList: { gap: 6 },
  stripRow: { padding: 6, gap: 3, borderWidth: 1, borderColor: theme.divider, borderRadius: theme.radiusSm },
  stripHead: { alignSelf: 'flex-start' },
  stripHeading: { fontSize: 12, fontWeight: '700', color: theme.ink },
}));
