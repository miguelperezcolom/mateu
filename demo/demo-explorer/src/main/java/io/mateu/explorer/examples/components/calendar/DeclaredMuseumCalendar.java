package io.mateu.explorer.examples.components.calendar;

import io.mateu.uidl.data.Calendar;
import io.mateu.uidl.data.CalendarEvent;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.util.List;

/** The anchor date selects the month containing both events. */
public class DeclaredMuseumCalendar implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return Calendar.builder()
        .month(LocalDate.of(2026, 11, 1))
        .events(List.of(
            CalendarEvent.builder().id("tour").title("Guided tour")
                .date(LocalDate.of(2026, 11, 10)).build(),
            CalendarEvent.builder().id("gala").title("Patrons' gala")
                .date(LocalDate.of(2026, 11, 21)).build()))
        .build();
  }
}
