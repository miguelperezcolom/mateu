# Use a date in the URL so the next day can be bookmarked.
from datetime import date, timedelta
from typing import Annotated
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.uidl import Navigate, ReadOnly, TitleSupplier, button

PATH = "/x/behaviour/deep-links/days/"


class DayPlan(TitleSupplier):
    date: Annotated[str, ReadOnly()] = "2026-12-20"
    arrivals: Annotated[str, ReadOnly()] = "2 arrivals"

    def title(self):
        self.arrivals = f"{date.fromisoformat(self.date).day % 5 + 2} arrivals"
        return "Plan for " + self.date

    @button("‹ Previous day")
    def previous(self):
        return Navigate(PATH + (date.fromisoformat(self.date) - timedelta(days=1)).isoformat())

    @button("Next day ›")
    def next(self):
        return Navigate(PATH + (date.fromisoformat(self.date) + timedelta(days=1)).isoformat())


class DayRoutes(RouteEntrySupplier):
    def routes(self):
        return [RouteEntry(route=PATH[1:] + ":date", view_model=f"{__name__}.DayPlan")]
