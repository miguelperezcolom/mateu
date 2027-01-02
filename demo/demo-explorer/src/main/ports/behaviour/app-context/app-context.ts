// Select a fiscal year and one of forty hotels in the application header.
import { app, appContext, menuItem, plainText, title, ui } from "@mateu-io/server";

enum FiscalYear { FY2025 = "FY2025", FY2026 = "FY2026", FY2027 = "FY2027" }

@ui("/bookings")
@title("Bookings today")
export class BookingsToday {
  @plainText() hotel = "${appState.hotel}";
  @plainText() year = "${appState.fiscalYear}";
}

@ui("/app-context")
@app("App context demo")
export class AppContextDemoApp {
  @appContext("Year", FiscalYear, "FY2026")
  fiscalYear() { return FiscalYear.FY2025; }

  @appContext("Hotel")
  hotel() {
    const cities = ["Palma", "Madrid", "Lisbon", "Paris", "Rome", "Berlin"];
    return Array.from({ length: 40 }, (_, i) => ({
      value: "H" + (i + 1), label: "Hotel " + cities[(i + 1) % 6] + " " + (i + 1),
    }));
  }

  @menuItem({ label: "Bookings", view: BookingsToday })
  bookings(): void {}
}
