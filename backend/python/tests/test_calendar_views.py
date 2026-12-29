"""Calendar views (day, week, month, list), per-date cells and clickable dates — the shape of a
hotel's Property Calendar: the view switcher re-renders the period, the chevrons step by the
view, a week across two months asks both, and a date's cell runs its action with the date.
Mirrors Java's CalendarViewsSyncTest."""

from __future__ import annotations

import json
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.uidl import CalendarPage, title, ui  # noqa: E402
from mateu_ui.uidl import components as fluent  # noqa: E402
from mateu_ui.uidl.components import CalendarDay, CalendarView  # noqa: E402


@ui("property-calendar")
@title("Property calendar")
class PropertyCalendar(CalendarPage):
    def initial_month(self):
        return date(2026, 10, 28)

    def views(self):
        return [CalendarView.month, CalendarView.week, CalendarView.day, CalendarView.list]

    def events(self, month, http_request):
        if month.month == 10:
            return [
                fluent.CalendarEvent(
                    id="conv", title="Convention", date=date(2026, 10, 29),
                    end_date=date(2026, 10, 31), start_time="09:00", end_time="18:00",
                )
            ]
        return [fluent.CalendarEvent(id="gala", title="Gala", date=date(2026, 11, 1))]

    def action_on(self, event, http_request):
        return f"/events/{event.id}"

    def days(self, date_from, date_to, http_request):
        out, d = [], date_from
        while d <= date_to:
            out.append(CalendarDay(d, f"Avail {d.day}", "danger" if d.day == 30 else None))
            d += timedelta(days=1)
        return out

    def days_clickable(self):
        return True

    def action_on_day(self, day, http_request):
        return f"/availability?date={day.isoformat()}"


@ui("room-restrictions")
@title("Room restrictions")
class RoomRestrictions(CalendarPage):
    """A restrictions calendar for rooms: the year at a glance, the next 30 days and the past
    14 — no day view, so a drill-down into a day shows its month."""

    asked: list = []

    def initial_month(self):
        return date(2027, 3, 10)

    def views(self):
        return [CalendarView.year, CalendarView.rolling, CalendarView.past, CalendarView.month]

    def past_days(self):
        return 14

    def events(self, month, http_request):
        RoomRestrictions.asked.append(month)
        day = month.replace(day=12)
        return [
            fluent.CalendarEvent(id=f"min-{month}", title="Min stay 2", date=day),
            fluent.CalendarEvent(id=f"cta-{month}", title="Closed to arrival", date=day),
        ]

    def action_on(self, event, http_request):
        return f"/restrictions/{event.id}"

    def days(self, date_from, date_to, http_request):
        out, d = [], date_from
        while d <= date_to:
            out.append(CalendarDay(d, None, "warning" if d.day == 12 else None))
            d += timedelta(days=1)
        return out


MODULE = sys.modules[__name__]


def run(action_id=None, state=None, parameters=None, page="PropertyCalendar",
        route="/property-calendar"):
    return SyncHandler(MateuRegistry(MODULE)).handle(
        RunActionRq(route=route, actionId=action_id,
                    serverSideType=f"{__name__}.{page}",
                    initiatorComponentId="cal_app",
                    componentState=state or {}, parameters=parameters or {})
    )


def collect(node, type_name):
    """Every wire object carrying ``"type": type_name``, anywhere in the tree."""
    found = []

    def walk(n):
        if isinstance(n, dict):
            if n.get("type") == type_name:
                found.append(n)
            for v in n.values():
                walk(v)
        elif isinstance(n, list):
            for v in n:
                walk(v)

    walk(node)
    return found


def tree(inc):
    return json.loads(inc.model_dump_json(by_alias=True))


def calendar_of(inc):
    calendars = collect(tree(inc), "Calendar")
    assert len(calendars) == 1
    return calendars[0]


def test_month_view_carries_its_days_the_clickable_dates_and_the_view_switcher():
    inc = run()
    calendar = calendar_of(inc)
    assert calendar["view"] == "month"
    assert calendar["dayActionId"] == "openCalendarDay"
    assert len(calendar["days"]) == 31
    assert calendar["days"][29]["tone"] == "danger"
    event = calendar["events"][0]
    assert event["endDate"] == "2026-10-31"
    assert event["startTime"] == "09:00"
    labels = {b.get("label") for b in collect(tree(inc), "Button")}
    assert {"Month", "Week", "Day", "List"} <= labels


def test_the_week_view_spans_two_months_and_asks_both():
    calendar = calendar_of(
        run("switchCalendarView", {"month": "2026-10-28"}, {"_view": "week"})
    )
    assert calendar["view"] == "week"
    # Mon 26 Oct → Sun 1 Nov: the October convention and the November gala
    assert [e["id"] for e in calendar["events"]] == ["conv", "gala"]
    assert calendar["days"][0]["date"] == "2026-10-26"
    assert len(calendar["days"]) == 7


def test_the_chevrons_step_by_the_view():
    calendar = calendar_of(run("nextCalendarMonth", {"month": "2026-10-28", "view": "day"}))
    assert calendar["view"] == "day"
    assert calendar["month"] == "2026-10-29"
    assert len(calendar["days"]) == 1


def test_clicking_a_date_runs_the_day_action():
    inc = run("openCalendarDay", {"month": "2026-10-28"}, {"_date": "2026-10-30"})
    navigations = [c for c in inc.commands if c.type == "NavigateTo"]
    assert len(navigations) == 1
    assert navigations[0].data == "/availability?date=2026-10-30"


def restrictions(action_id=None, state=None, parameters=None):
    return run(action_id, state, parameters, page="RoomRestrictions", route="/room-restrictions")


def test_the_year_view_carries_the_whole_year_and_asks_every_month():
    RoomRestrictions.asked.clear()
    inc = restrictions()
    calendar = calendar_of(inc)
    assert calendar["view"] == "year"
    assert calendar["month"] == "2027-03-10"
    assert len(calendar["days"]) == 365
    assert calendar["days"][0]["date"] == "2027-01-01"
    assert calendar["days"][-1]["date"] == "2027-12-31"
    assert len(calendar["events"]) == 24
    assert date(2027, 1, 1) in RoomRestrictions.asked
    assert date(2027, 12, 1) in RoomRestrictions.asked
    assert calendar["rollingDays"] == 30
    assert calendar["pastDays"] == 14
    assert calendar["viewActionId"] == "switchCalendarView"
    labels = {b.get("label") for b in collect(tree(inc), "Button")}
    assert {"Year", "Next 30 days", "Past 14 days", "Month"} <= labels


def test_the_windows_default_to_thirty_days():
    calendar = calendar_of(run())
    assert calendar["rollingDays"] == 30
    assert calendar["pastDays"] == 30
    assert calendar["viewActionId"] == "switchCalendarView"


def test_the_chevrons_step_a_year_in_the_year_view():
    calendar = calendar_of(
        restrictions("previousCalendarMonth", {"month": "2027-03-10", "view": "year"})
    )
    assert calendar["month"] == "2026-03-10"
    assert calendar["days"][0]["date"] == "2026-01-01"


def test_the_rolling_view_shows_the_next_days_and_steps_by_them():
    calendar = calendar_of(
        restrictions("switchCalendarView", {"month": "2027-03-10"}, {"_view": "rolling"})
    )
    assert calendar["view"] == "rolling"
    assert len(calendar["days"]) == 30
    assert calendar["days"][0]["date"] == "2027-03-10"
    assert calendar["days"][-1]["date"] == "2027-04-08"
    # the March and April restrictions: two entries on the same day each
    assert [e["date"] for e in calendar["events"]] == [
        "2027-03-12", "2027-03-12", "2027-04-12", "2027-04-12"
    ]
    following = calendar_of(
        restrictions("nextCalendarMonth", {"month": "2027-03-10", "view": "rolling"})
    )
    assert following["month"] == "2027-04-09"


def test_the_past_view_ends_on_the_anchor():
    calendar = calendar_of(
        restrictions("switchCalendarView", {"month": "2027-03-10"}, {"_view": "past"})
    )
    assert calendar["view"] == "past"
    assert len(calendar["days"]) == 14
    assert calendar["days"][0]["date"] == "2027-02-25"
    assert calendar["days"][-1]["date"] == "2027-03-10"
    previous = calendar_of(
        restrictions("previousCalendarMonth", {"month": "2027-03-10", "view": "past"})
    )
    assert previous["month"] == "2027-02-24"


def test_a_drill_down_into_a_day_without_a_day_view_shows_its_month():
    calendar = calendar_of(
        restrictions("switchCalendarView", {"month": "2027-03-10", "view": "year"},
                     {"_view": "day", "_date": "2027-07-04"})
    )
    assert calendar["view"] == "month"
    assert calendar["month"] == "2027-07-04"
    assert len(calendar["days"]) == 31


def test_a_drill_down_into_a_day_with_a_day_view_shows_the_day():
    calendar = calendar_of(
        run("switchCalendarView", {"month": "2026-10-28"}, {"_view": "day", "_date": "2026-10-30"})
    )
    assert calendar["view"] == "day"
    assert calendar["month"] == "2026-10-30"


def test_an_unknown_view_leaves_the_current_one():
    calendar = calendar_of(
        run("switchCalendarView", {"month": "2026-10-28", "view": "week"}, {"_view": "decade"})
    )
    assert calendar["view"] == "week"


def test_date_annotations_resolve_even_when_the_field_is_named_date():
    from mateu_ui.core.reflection import _local_hints

    for cell in (CalendarDay, fluent.HeatCell, fluent.CalendarEvent):
        assert _local_hints(cell)["date"] == date | None
