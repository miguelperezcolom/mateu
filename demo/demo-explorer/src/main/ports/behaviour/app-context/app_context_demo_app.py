# Select a fiscal year and one of forty hotels in the application header.
from enum import Enum
from typing import Annotated
from mateu_ui.uidl import PlainText, app, app_context, menu_item, title, ui


class FiscalYear(Enum):
    FY2025, FY2026, FY2027 = "FY2025", "FY2026", "FY2027"


@ui("bookings")
@title("Bookings today")
class BookingsToday:
    hotel: Annotated[str, PlainText()] = "${appState.hotel}"
    year: Annotated[str, PlainText()] = "${appState.fiscalYear}"


@app("App context demo")
class AppContextDemoApp:
    @app_context("Year", default_value="FY2026")
    def fiscal_year(self) -> FiscalYear:
        return FiscalYear.FY2025

    @app_context("Hotel")
    def hotel(self):
        cities = ["Palma", "Madrid", "Lisbon", "Paris", "Rome", "Berlin"]
        return [(f"H{i}", f"Hotel {cities[i % 6]} {i}") for i in range(1, 41)]

    @menu_item("Bookings")
    def bookings(self) -> BookingsToday:
        return BookingsToday()
