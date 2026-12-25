package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.calendar.CalendarPage;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.CalendarDto;
import io.mateu.dtos.CalendarEventDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.CalendarEvent;
import io.mateu.uidl.data.CalendarView;
import io.mateu.uidl.interfaces.HttpRequest;
import java.net.URI;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/** An event needs no id: each one is drawn, and clicking it opens that one and no other. */
class CalendarEventsWithoutIdSyncTest {

  private static final LocalDate DAY = LocalDate.of(2028, 2, 1);

  @UI("/shifts")
  public static class Shifts extends CalendarPage {

    @Override
    protected LocalDate initialMonth() {
      return DAY;
    }

    @Override
    protected List<CalendarView> views() {
      return List.of(CalendarView.month, CalendarView.year);
    }

    @Override
    protected List<CalendarEvent> events(LocalDate month, HttpRequest httpRequest) {
      // the same list whatever the month, as a page that filters nothing answers
      return List.of(
          CalendarEvent.builder().date(DAY).title("First").build(),
          CalendarEvent.builder().date(DAY).title("Second").build(),
          shift("10:00", "11:00"),
          shift("12:00", "13:00"),
          shift("14:00", "15:00"),
          shift("14:00", "15:00"),
          CalendarEvent.builder().date(DAY).title("Named").id("n1").build());
    }

    private static CalendarEvent shift(String start, String end) {
      return CalendarEvent.builder().date(DAY).title("Shift").startTime(start).endTime(end).build();
    }

    @Override
    protected Object actionOn(CalendarEvent event, HttpRequest httpRequest) {
      return URI.create("/opened/" + event.title() + "/" + event.startTime() + "/" + event.id());
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Shifts.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private UIIncrementDto run(
      String actionId, Map<String, Object> state, Map<String, Object> parameters) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/shifts")
            .consumedRoute("/shifts")
            .serverSideType(Shifts.class.getName())
            .actionId(actionId)
            .initiatorComponentId("cal_app")
            .componentState(state)
            .parameters(parameters)
            .build());
  }

  private static List<CalendarEventDto> eventsOf(UIIncrementDto increment) {
    return FieldKindsSyncTest.collect(increment.fragments().get(0).component(), CalendarDto.class)
        .get(0)
        .events();
  }

  private String click(CalendarEventDto event, Map<String, Object> state) {
    var clicked = new HashMap<String, Object>();
    clicked.put("id", event.id());
    clicked.put("title", event.title());
    var answer = run("openCalendarEvent", state, Map.of("_clickedEvent", clicked));
    return answer.commands().stream()
        .map(command -> String.valueOf(command.data()))
        .findFirst()
        .orElse("nothing");
  }

  @Test
  void everyEventIsDrawn() {
    assertThat(eventsOf(mateu.sync("/shifts"))).hasSize(7);
    // the year asks all twelve months, which answer the same events: still each one once
    assertThat(eventsOf(run("switchCalendarView", Map.of(), Map.of("_view", "year")))).hasSize(7);
  }

  @Test
  void eachEventOpensItself() {
    var events = eventsOf(mateu.sync("/shifts"));

    assertThat(click(events.get(1), Map.of())).isEqualTo("/opened/Second/null/null");
    assertThat(click(events.get(2), Map.of())).isEqualTo("/opened/Shift/10:00/null");
    assertThat(click(events.get(3), Map.of())).isEqualTo("/opened/Shift/12:00/null");
    assertThat(click(events.get(5), Map.of())).isEqualTo("/opened/Shift/14:00/null");
    assertThat(click(events.get(6), Map.of())).isEqualTo("/opened/Named/null/n1");
  }

  @Test
  void anEventThatCannotBeToldOpensNoOther() {
    var gone =
        new CalendarEventDto(
            null, "Gone", DAY.toString(), null, null, null, null, "openCalendarEvent");

    assertThat(click(gone, Map.of())).doesNotStartWith("/opened");
    // nor the one clicked before
    assertThat(click(gone, Map.of("_eventId", "n1"))).doesNotStartWith("/opened");
  }
}
