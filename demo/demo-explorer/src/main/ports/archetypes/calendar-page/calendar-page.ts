// Mark closed Mondays and open an event or a date to see its details.
import { type CalendarDay, type CalendarEvent, CalendarPage, CalendarView, Message, ui } from "@mateu-io/server";

@ui("calendar-page")
export class ExhibitionCalendar extends CalendarPage {
  override views() { return [CalendarView.month, CalendarView.week, CalendarView.day, CalendarView.list]; }

  events(): CalendarEvent[] {
    const now = new Date();
    const day = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
    return [
      { id: "tour", title: "Curator's tour", date: day(0), startTime: "11:00", endTime: "12:00", color: "#6b8e23" },
      { id: "opening", title: "Opening night · Impressions of light", date: day(2), startTime: "19:00", endTime: "22:00", color: "#7b3f8c" },
      { id: "install", title: "Installation · gallery 6", date: day(5), endDate: day(8), color: "#2c6e8f" },
      { id: "courier", title: "Loan courier arrives", date: day(12), startTime: "09:30", endTime: "10:30", color: "#c74634" },
    ];
  }
  override days(from: Date, to: Date) {
    const days: CalendarDay[] = [];
    for (const d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
      if (d.getDay() === 1) days.push({ date: new Date(d), label: "Closed", tone: "warning" });
    }
    return days;
  }
  override daysClickable() { return true; }
  override actionOnDay(day: Date) {
    return Message.info("Group bookings on " + day.toLocaleDateString("sv-SE"));
  }
  actionOn(event: CalendarEvent) { return Message.info(event.title ?? ""); }
  override showCreate() { return true; }
  override createAction() { return Message.success("A new-event form would open here."); }
}
