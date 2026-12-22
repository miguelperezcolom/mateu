---
title: Calendar
description: Show events by month, week, day, year, the next or past N days, or as an agenda — a schedule, a team calendar, a restrictions calendar with several entries per date.
---

**Status:** ✅ Implemented

## Intent

Show dated items — a team schedule, a content plan, bookings — on a familiar month grid, so *when* things happen reads at a glance and clustering is visible.

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Use the `Calendar` component: `month` is any `LocalDate` in the month to display (the grid is derived from it), and each `CalendarEvent` is placed on its `date` as a small chip. A chip carries an optional accent `color` and an optional `actionId` that makes it clickable (dispatches the standard `action-requested` event).

```java
@Section("March 2026")
Component calendar = Calendar.builder()
        .month(LocalDate.of(2026, 3, 1))
        .events(List.of(
                CalendarEvent.builder().title("Sprint planning")
                        .date(LocalDate.of(2026, 3, 2)).color("#3b82f6").build(),
                CalendarEvent.builder().title("Release 3.1")
                        .date(LocalDate.of(2026, 3, 13)).color("#10b981")
                        .actionId("openRelease").build()))
        .build();
```

![Team calendar](/images/docs/calendar/team-calendar.png)

The renderer is dependency-free (a Monday-first CSS grid), themes through the standard CSS variables, marks today, and works in dark mode.

### Views, dates that carry information, dates that act

- **`view`** — `CalendarView.month` (default), `week` (Monday to Sunday around the anchor, events with their times), `day` (the anchor date) or `list` (the month's agenda, grouped by date). `month` stays the **anchor** date for every view.
- **`views`** — when it lists more than one view, a switcher changes the view **in place** (client-side, no round trip).
- **`days`** — a `CalendarDay(date, label, tone)` per date puts a short label in the date's cell and tints it (`info`, `success`, `warning`, `danger`, `neutral`): the maximum availability of a hotel's Property Calendar, a restriction, a closing.
- **`dayActionId`** — makes the date cells clickable; the action receives the date as `_date`.
- Events gain **`endDate`** (inclusive — a multi-day event appears on each of its days) and **`startTime`/`endTime`** (`"HH:mm"`, shown in the week, day and list views).

```java
Calendar.builder()
        .month(LocalDate.of(2026, 10, 12))
        .view(CalendarView.list)
        .views(List.of(CalendarView.list, CalendarView.month))
        .days(List.of(new CalendarDay(LocalDate.of(2026, 10, 30), "Avail 3", "danger")))
        .dayActionId("openDay")
        .events(List.of(CalendarEvent.builder().title("Tech Summit").date(LocalDate.of(2026, 10, 15))
                .endDate(LocalDate.of(2026, 10, 18)).startTime("09:00").endTime("18:00").build()))
        .build();
```

### The year and rolling windows (3.4)

Three more views, for calendars that are read **across a long period** — a restrictions or
availability calendar for rooms, a staff rota, a maintenance plan:

- **`CalendarView.year`** — the anchor's year as twelve mini-months. A date with events is marked
  (bold, with a dot) and a date with a `days` tone is tinted; its tooltip and accessible name say
  the date, its label and how many entries it has. Clicking a **day** drills into the day view,
  clicking a **month's name** drills into that month (see *Drill-downs* below). The year's dates do
  not run `dayActionId` — they are too small to be a target of their own.
- **`CalendarView.rolling`** — the **`rollingDays`** days *starting* at the anchor date ("the next
  30 days").
- **`CalendarView.past`** — the **`pastDays`** days *ending* at the anchor date ("the past 14
  days").

Both windows default to 30 days. They render as a compact strip of day cells, seven per row from
the window's first date (not aligned to Monday — the window starts where you say). A cell lists up
to **three entries** with their times, then a **"+N more"** whose tooltip names the rest and which
drills into the day. The cell keeps everything a month cell has: its `days` label and tone, today's
mark, and `dayActionId`.

```java
// a restrictions calendar for rooms: several entries per date
Calendar.builder()
        .month(LocalDate.of(2027, 3, 10))                   // the anchor
        .view(CalendarView.rolling)
        .views(List.of(CalendarView.year, CalendarView.rolling, CalendarView.past, CalendarView.month,
                CalendarView.day))
        .rollingDays(30)
        .pastDays(14)
        .days(List.of(new CalendarDay(LocalDate.of(2027, 3, 12), "Sold out", "danger")))
        .events(List.of(
                CalendarEvent.builder().title("Min stay 2").date(LocalDate.of(2027, 3, 12)).build(),
                CalendarEvent.builder().title("Closed to arrival").date(LocalDate.of(2027, 3, 12)).build(),
                CalendarEvent.builder().title("Rate 120").date(LocalDate.of(2027, 3, 12)).build(),
                CalendarEvent.builder().title("Group block").date(LocalDate.of(2027, 3, 12))
                        .endDate(LocalDate.of(2027, 3, 14)).build()))
        .build();
```

The switcher names the windows with their length — *Year*, *Next 30 days*, *Past 14 days* — in
the UI's language.

**Drill-downs.** A drill-down (a year's day or month, a cell's "+N more") switches the calendar in
place to the target view and moves it to that date — when the target is among `views`; a missing
day view falls back to the month view, and with neither the element is not clickable (a view the
switcher does not offer would trap the user in it). Set **`viewActionId`** to have the server decide
instead: the calendar then dispatches that action with the parameters `_view` (`day` or `month`) and
`_date` (an ISO date) — what `CalendarPage` does, below.

The bare `Calendar` has no previous/next arrows of its own (as before): moving through time is the
job of the page that owns the data — `CalendarPage`'s toolbar, or your own buttons that re-render
the calendar with another anchor.

**Other backends.** .NET: `CalendarView.Year` / `Rolling` / `Past`, the `Calendar` properties
`RollingDays`, `PastDays`, `ViewActionId`, and `CalendarPage.RollingDays()` / `PastDays()`; Python:
`CalendarView.year` / `rolling` / `past`, `rolling_days`, `past_days`, `view_action_id`, and
`CalendarPage.rolling_days()` / `past_days()`; TypeScript: `CalendarView.year` / `rolling` / `past`,
`rollingDays`, `pastDays`, `viewActionId`, and `CalendarPage.rollingDays()` / `pastDays()`. The wire
is the same everywhere (conformance case `calendar-views`).

## Calendar page (the RDS template)

The `CalendarPage` archetype turns the component into the full Redwood **Calendar** page template: a calendar toolbar — previous/next chevrons, a *Today* button, the view switcher and an optional primary *+ Create* button — over the calendar. Navigation re-runs `events(month)` for every month the displayed period touches (so events can be fetched per month), and clicking an event runs `actionOn(event)`. Override `views()` to offer the week, day and list views (the chevrons then step by the view's period), `days(from, to)` to put a label and a tone in each date, and `daysClickable()` + `actionOnDay(date)` to make the dates act — the shape of OPERA's Property Calendar (demo: `demo-vb-pms` `/home/calendar`).

```java
@UI("/calendar-demo")
@Title("Housekeeping calendar")
public class HousekeepingCalendar extends CalendarPage {

    @Autowired HousekeepingSchedule schedule;    // your use case / repository

    @Override
    protected List<CalendarEvent> events(LocalDate month, HttpRequest httpRequest) {
        return schedule.eventsOf(month);          // fetched per month
    }
    @Override
    protected Object actionOn(CalendarEvent event, HttpRequest httpRequest) {
        return URI.create("/bookings/" + event.id());
    }
    @Override protected boolean showCreate() { return true; }
    @Override protected Object createAction(HttpRequest httpRequest) {
        return URI.create("/todo-list-demo");
    }
}
```

![Calendar page](/images/docs/calendar/calendar-demo.png)

- **Year and rolling windows (3.4):** list `CalendarView.year`, `rolling` or `past` in `views()`
  and size the windows with `rollingDays()` / `pastDays()` (30 by default). ‹ / › step by a
  **year** in the year view and by the **window's length** in the rolling views; *Today* moves the
  anchor to today (so *Next 30 days* starts today and *Past 14 days* ends today). The year view
  fetches `events(month)` once per month of the year. With more than one view, the page's calendar
  carries `viewActionId = "switchCalendarView"`: a drill-down from the year view round-trips, and
  the toolbar shows the view it landed on (a page without a day view lands on the month).

```java
@UI("/room-restrictions")
@Title("Room restrictions")
public class RoomRestrictions extends CalendarPage {

    @Autowired RestrictionsQuery restrictions;   // your use case / repository

    @Override protected List<CalendarView> views() {
        return List.of(CalendarView.rolling, CalendarView.past, CalendarView.year, CalendarView.month,
                CalendarView.day);
    }
    @Override protected int pastDays() { return 14; }
    @Override
    protected List<CalendarEvent> events(LocalDate month, HttpRequest httpRequest) {
        return restrictions.ofMonth(month);       // several entries per date
    }
    @Override
    protected Object actionOn(CalendarEvent event, HttpRequest httpRequest) {
        return URI.create("/restrictions/" + event.id());
    }
}
```

- `initialMonth()` defaults to the current month; the displayed month is page state, so ‹ / › and *Today* round-trip through the backend and re-fetch.
- Works on every renderer — Vaadin, Redwood, React Native and the IntelliJ plugin — and on the .NET (`CalendarPage`) and Python (`CalendarPage`) backends. On Redwood the calendar **is Spectra's `oj-sp-calendar`**, fed from what the page sends (no Oracle data provider): a `CalendarPage`'s ‹ / › / *Today*, view buttons and *Create* are the component's own toolbar, running the page's actions; the date labels and tones are painted on its cells. Event colours map to the closest of Spectra's six event colours (it has no per-event colour). If the component cannot load, a grid drawn with Redwood's tokens is shown instead.

## Redwood parameter and slot reference

What the Redwood `calendar` template exposes, and what Mateu gives you for it. This is the template
with the **largest open surface** of the set — the underlying component is a month grid. The
canonical page-header elements shared by every template are documented once in
[Page templates](/ux-patterns/page-templates/).

**Legend:** ✅ supported · 🟡 partial · — not supported · ⚪ deliberately out of scope

| Redwood prop / slot | Mateu | |
|---|---|---|
| `calendarEvents` | `events(LocalDate month, HttpRequest)` — fetched per displayed month, server-side | ✅ |
| Month navigation | ‹ / › / *Today* round-trip through the backend; `initialMonth()` sets the start; `goCalendarToDate` (parameter `_date`, an ISO date) jumps to the period holding any date. Redwood: Spectra's toolbar buttons run them, and its title date picker runs `goCalendarToDate` (only against a backend that advertises it — 3.0-beta.13+; Java, .NET `ICalendarPage.GoToDate`, Python `go_calendar_to_date`) | ✅ |
| `displayOptions.createEvent` / `createEventLabel` | `showCreate()` + `createAction(HttpRequest)` | ✅ |
| Event click | `actionOn(CalendarEvent, HttpRequest)` — return a `URI` to navigate | ✅ |
| `selectedViewValue` + `displayOptions {monthView, weekView, dayView, listView}` | `views()` (+ `Calendar.view`/`views`): month, week, day and list | ✅ |
| Year view, rolling windows | `CalendarView.year` / `rolling` / `past` (+ `rollingDays()` / `pastDays()`) — beyond the template: Spectra's calendar has no such views, so Redwood draws them with its own token-styled grid | ✅ |
| Date cell content / date click | `days(from, to)` labels and tones; `daysClickable()` + `actionOnDay(date)` | ✅ |
| `displayOptions.firstDayOfWeek` | Monday-first on every renderer (Redwood: `firstDayOfWeek: monday`) | 🟡 |
| `displayOptions {eventCounter, eventSortCriteria, eventDetailMode}` | Redwood: Spectra's defaults (`eventCounter: auto`, its own sort; `eventDetailMode` off — a click runs `actionOn`) | 🟡 |
| `calendarProviders[]` + `visibleCalendars[]` (multi-calendar) | — one event source per page | — |
| `selectionMode: none \| single \| multiple` | events are actionable, not selectable | 🟡 |
| `readonly` | the calendar is read-only by design; pair it with a form to create or move events | ⚪ |
| `emptyState {primaryText}` | — | — |
| `eventDetailActions[]` | a single `actionOn` per event | 🟡 |
| **Slots** `eventTemplate` / `tooltipTemplate` / `eventDetailTemplate` | — events render as chips with an optional accent `color` (Redwood: Spectra's own event chip, the colour mapped to its palette); the chip shape is not overridable | — |
| `spCalendarEventCreate` / `Update` / `DetailAction` | `createCalendarEvent` / `openCalendarEvent` cover create and open; there is no update event | 🟡 |

## When to use it

Use a `Calendar` to show **dated events by month, week, day, year, a rolling window or as an agenda** for scanning and light interaction (click an event to drill in). It is read-only by design; for scheduling/drag-to-create, pair it with a form that creates or moves events and re-renders. Demo: `/calendar-demo`.

**See it live in the Explorer:** [Calendar page](https://explorer.mateu.io/archetypes/collections/calendar-page) · [Calendar](https://explorer.mateu.io/components/visualisation/calendar)
