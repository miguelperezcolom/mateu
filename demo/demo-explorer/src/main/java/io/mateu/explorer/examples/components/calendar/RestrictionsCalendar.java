package io.mateu.explorer.examples.components.calendar;

import io.mateu.uidl.data.Calendar;
import io.mateu.uidl.data.CalendarDay;
import io.mateu.uidl.data.CalendarEvent;
import io.mateu.uidl.data.CalendarView;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * A restrictions calendar for rooms, read across a long period: the next 30 days (the initial
 * view), the past 14 and the whole year at a glance. A date holds several entries — a minimum stay,
 * closed to arrival, a rate, a group block — and a cell shows three of them and a "+N more" that
 * drills into the day; a day or a month of the year view drills into it too.
 */
public class RestrictionsCalendar implements ComponentTreeSupplier {

  static final LocalDate ANCHOR = LocalDate.of(2026, 11, 9);

  @Override
  public Component component(HttpRequest httpRequest) {
    return Calendar.builder()
        .month(ANCHOR)
        .view(CalendarView.rolling)
        .views(
            List.of(
                CalendarView.rolling,
                CalendarView.past,
                CalendarView.year,
                CalendarView.month,
                CalendarView.day))
        .rollingDays(30)
        .pastDays(14)
        .dayActionId("dayClicked")
        .days(
            List.of(
                new CalendarDay(ANCHOR.plusDays(3), "Sold out", "danger"),
                new CalendarDay(ANCHOR.plusDays(12), "Few left", "warning"),
                new CalendarDay(ANCHOR.minusDays(5), "Closed", "neutral")))
        .events(restrictions())
        .build();
  }

  private static List<CalendarEvent> restrictions() {
    var entries = new ArrayList<CalendarEvent>();
    for (int i = -40; i < 120; i += 4) {
      var date = ANCHOR.plusDays(i);
      entries.add(entry("min" + i, "Min stay 2", date, "#2563eb"));
      if (i % 8 == 0) {
        entries.add(entry("cta" + i, "Closed to arrival", date, "#dc2626"));
        entries.add(entry("rate" + i, "Rate 120", date, "#16a34a"));
        entries.add(entry("ctd" + i, "Closed to departure", date, "#b45309"));
      }
    }
    entries.add(
        CalendarEvent.builder()
            .id("group")
            .title("Group block — 12 rooms")
            .date(ANCHOR.plusDays(3))
            .endDate(ANCHOR.plusDays(6))
            .color("#7c3aed")
            .build());
    return entries;
  }

  private static CalendarEvent entry(String id, String title, LocalDate date, String color) {
    return CalendarEvent.builder().id(id).title(title).date(date).color(color).build();
  }

  public Message dayClicked(HttpRequest httpRequest) {
    var date = httpRequest.runActionRq().parameters().get("_date");
    return new Message("Restrictions of " + date);
  }
}
