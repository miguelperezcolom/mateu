package io.mateu.sample1.backoffice;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.BulletedList;
import io.mateu.uidl.data.Calendar;
import io.mateu.uidl.data.CalendarEvent;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.fluent.Component;
import java.time.LocalDate;
import java.util.List;

/** Conditions › Allotment: a calendar, its legend and the level's own action bar. */
public class HotelAllotment {

  private static final LocalDate MONTH = LocalDate.of(2027, 3, 1);

  public Component calendar =
      new Calendar(
          "allotment-calendar",
          MONTH,
          List.of(
              CalendarEvent.builder().id("a1").title("Closed: group block").date(MONTH.withDayOfMonth(5)).color("#c74634").build(),
              CalendarEvent.builder().id("a2").title("Release 10 rooms").date(MONTH.withDayOfMonth(12)).color("#2e7d32").build()),
          null,
          null);

  public Component legend =
      new BulletedList("allotment-legend", List.of("Red: closed to sale", "Green: rooms released"), null, null);

  @Toolbar
  @Action(validationRequired = false)
  @Label("Release rooms")
  public Message releaseRooms() {
    return new Message("Rooms released");
  }

  @Toolbar
  @Action(validationRequired = false)
  @Label("Close sale")
  public Message closeSale() {
    return new Message("Sale closed");
  }
}
