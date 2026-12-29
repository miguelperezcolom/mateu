// The anchor date selects the month containing both events.
import { Calendar, ui } from "@mateu-io/server";

@ui("museum-calendar")
export class MuseumCalendar {
  component() {
    return new Calendar({
      month: "2026-11-01",
      events: [
        { id: "tour", title: "Guided tour", date: "2026-11-10" },
        { id: "gala", title: "Patrons' gala", date: "2026-11-21" },
      ],
    });
  }
}
