# calendar-views

**Pins:** the calendar's year and rolling views (3.4) on the wire. A `Calendar` on the `rolling`
view — anchored on a fixed date, `views` listing `rolling`, `past`, `year` and `month`, one entry
and one toned day — carries the new members as given: `rollingDays` (7, the length of the window
STARTING at the anchor), `pastDays` (14, the length of the `past` window ENDING at it) and
`viewActionId` (`switchCalendarView`: a drill-down dispatches that action with `_view` and `_date`
instead of switching in place). A second, bare `Calendar` on the `year` view pins the view's wire
name and that the three members stay absent when unset.

Spelled Java `Calendar.builder().rollingDays(7).pastDays(14).viewActionId(...)` /
`CalendarView.rolling`, .NET `RollingDays`/`PastDays`/`ViewActionId` / `CalendarView.Rolling`,
Python `rolling_days`/`past_days`/`view_action_id` / `CalendarView.rolling`, TypeScript
`rollingDays`/`pastDays`/`viewActionId` / `CalendarView.rolling`.

A plain component, not the `CalendarPage` archetype: Java's archetype is a form-backed page
(hidden `_month`/`_view` fields) while the ports build it as a component tree, so its wire is not
the same shape; its period, step and switcher labels are pinned by each server's own tests
(`CalendarViewsSyncTest`, `CalendarViewsTests`, `test_calendar_views.py`,
`archetypePages.test.ts`). The days are not pinned for the year view (a year carries 365 of them).
