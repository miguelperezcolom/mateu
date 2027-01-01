package io.mateu.explorer.examples.components.planningboard;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.PlanningBlock;
import io.mateu.uidl.data.PlanningBoard;
import io.mateu.uidl.data.PlanningResource;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;

/**
 * A planning board by hours: with {@code slotMinutes} the columns are pieces of the hours of a day.
 * The tours to assign wait in the first row; a guide who is busy is refused with a message, and the
 * tour stays where it was. The actions are told local dates and times.
 */
public class TourPlan implements ComponentTreeSupplier {

  static final LocalDate DAY = LocalDate.of(2026, 11, 2);

  /** A guided tour and who leads it. */
  public record Tour(String id, String guide, LocalTime from, LocalTime to, String what) {}

  public List<Tour> tours =
      new ArrayList<>(
          List.of(
              new Tour("t1", "none", LocalTime.of(10, 0), LocalTime.of(11, 15), "School · 24"),
              new Tour("t2", "none", LocalTime.of(10, 30), LocalTime.of(11, 30), "Highlights · 8"),
              new Tour("t3", "ana", LocalTime.of(12, 0), LocalTime.of(13, 30), "Klimt · 12"),
              new Tour("t4", "sam", LocalTime.of(9, 10), LocalTime.of(10, 10), "Members · 6")));

  @Override
  public Component component(HttpRequest httpRequest) {
    return PlanningBoard.builder()
        .from(DAY)
        .slotMinutes(30)
        .dayStart(LocalTime.of(9, 0))
        .dayEnd(LocalTime.of(18, 0))
        .resources(
            List.of(
                PlanningResource.builder().id("none").label("To assign").build(),
                PlanningResource.builder().id("ana").label("Ana").group("Guides").build(),
                PlanningResource.builder().id("sam").label("Sam").group("Guides").build()))
        .blocks(
            tours.stream()
                .map(
                    tour ->
                        PlanningBlock.builder()
                            .id(tour.id())
                            .resourceId(tour.guide())
                            .start(DAY)
                            .startTime(tour.from())
                            .endTime(tour.to())
                            .label(tour.what())
                            .build())
                .toList())
        .moveActionId("assign")
        .build();
  }

  @Action
  public Object assign(HttpRequest httpRequest) {
    var p = httpRequest.runActionRq().parameters();
    var id = (String) p.get("_blockId");
    var guide = (String) p.get("_resourceId");
    var from = LocalDateTime.parse((String) p.get("_start")).toLocalTime();
    var to = LocalDateTime.parse((String) p.get("_end")).toLocalTime();
    var busy =
        tours.stream()
            .filter(tour -> !tour.id().equals(id) && tour.guide().equals(guide))
            .anyMatch(tour -> tour.from().isBefore(to) && from.isBefore(tour.to()));
    if (busy && !guide.equals("none")) {
      return Message.error("That guide has another tour then");
    }
    tours = new ArrayList<>(tours);
    tours.replaceAll(
        tour -> tour.id().equals(id) ? new Tour(id, guide, from, to, tour.what()) : tour);
    return this;
  }
}
