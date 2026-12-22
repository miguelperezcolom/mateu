package io.mateu.sample1.pages;

import io.mateu.core.infra.declarative.orchestrators.calendar.CalendarPage;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.CalendarDay;
import io.mateu.uidl.data.CalendarEvent;
import io.mateu.uidl.data.CalendarView;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * Demo of the year and rolling views of the {@link CalendarPage} archetype: a restrictions
 * calendar for rooms that opens on the next 30 days, offers the past 14 days, the year at a glance,
 * the month and the day. A date holds several entries (a cell lists three and "+N more"), ‹ / › step
 * by the window or by a year, and a day of the year view drills into that day on the server.
 *
 * <p>Anchored to a fixed date ({@link #ANCHOR}), like {@link HousekeepingCalendar}, so what each
 * view shows does not change from one day to the next.
 */
@UI("/arch/calendar-windows")
@Title("Room restrictions")
public class RoomRestrictionsCalendar extends CalendarPage {

  public static final LocalDate ANCHOR = LocalDate.of(2026, 3, 18);

  @Override
  protected LocalDate initialMonth() {
    return ANCHOR;
  }

  @Override
  protected List<CalendarView> views() {
    return List.of(
        CalendarView.rolling,
        CalendarView.past,
        CalendarView.year,
        CalendarView.month,
        CalendarView.day);
  }

  @Override
  protected int pastDays() {
    return 14;
  }

  @Override
  protected List<CalendarEvent> events(LocalDate month, HttpRequest httpRequest) {
    var entries = new ArrayList<CalendarEvent>();
    for (var date = month.withDayOfMonth(2);
        date.getMonth() == month.getMonth();
        date = date.plusDays(5)) {
      entries.add(entry("min-" + date, "Min stay 2", date));
      if (date.getDayOfMonth() % 2 == 0) {
        entries.add(entry("cta-" + date, "Closed to arrival", date));
        entries.add(entry("rate-" + date, "Rate 120", date));
        entries.add(entry("ctd-" + date, "Closed to departure", date));
        entries.add(entry("grp-" + date, "Group block", date));
      }
    }
    return entries;
  }

  private static CalendarEvent entry(String id, String title, LocalDate date) {
    return CalendarEvent.builder().id(id).title(title).date(date).build();
  }

  @Override
  protected List<CalendarDay> days(LocalDate from, LocalDate to, HttpRequest httpRequest) {
    return from.datesUntil(to.plusDays(1))
        .filter(date -> date.getDayOfMonth() == 22)
        .map(date -> new CalendarDay(date, "Sold out", "danger"))
        .toList();
  }

  @Override
  protected Object actionOn(CalendarEvent event, HttpRequest httpRequest) {
    return Message.success(event.title() + " — " + event.date());
  }
}
