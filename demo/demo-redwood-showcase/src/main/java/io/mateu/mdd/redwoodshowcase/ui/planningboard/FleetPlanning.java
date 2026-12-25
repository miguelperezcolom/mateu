package io.mateu.mdd.redwoodshowcase.ui.planningboard;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.PageWidth;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.PlanningBlock;
import io.mateu.uidl.data.PlanningBoard;
import io.mateu.uidl.data.PlanningResource;
import io.mateu.uidl.data.State;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.Callable;

/**
 * The «Planning board» template: resources down the side (vans, grouped by depot, with their class
 * and state as attribute columns), days across, each booking a bar. The header says how loaded the
 * fortnight is; the board is the work surface — drag a bar to another van or day, drag its edge to
 * change its length, drag across free days to book them, click a bar to read it. Documented in
 * doc/…/ux-patterns/planning-board-page.md; the same screen in YAML is the gallery page
 * tpl-planning-board.
 */
@UI("/planning-board-demo")
@Overline("Fleet")
@Title("Van planning · 1–21 February 2027")
@PageWidth(PageWidthStyle.FULL_WIDTH)
public class FleetPlanning {

  static final LocalDate FROM = LocalDate.of(2027, 2, 1);
  static final LocalDate TO = LocalDate.of(2027, 2, 21);

  /** A mutable demo booking (a static store shared by every request). */
  static final class Booking {
    final String id;
    String van;
    LocalDate start;
    LocalDate end;
    final String customer;
    final String status;

    Booking(String id, String van, int startDay, int days, String customer, String status) {
      this.id = id;
      this.van = van;
      this.start = FROM.plusDays(startDay - 1L);
      this.end = start.plusDays(days - 1L);
      this.customer = customer;
      this.status = status;
    }
  }

  static final List<PlanningResource> VANS =
      List.of(
          van("V-01", "Van 01 · 3.5 t", "North depot", "Large", "Ready"),
          van("V-02", "Van 02 · 3.5 t", "North depot", "Large", "Ready"),
          van("V-03", "Van 03 · 2.8 t", "North depot", "Medium", "Service due"),
          van("V-11", "Van 11 · 3.5 t", "South depot", "Large", "Ready"),
          van("V-12", "Van 12 · 2.0 t", "South depot", "Small", "Ready"),
          van("V-13", "Van 13 · 2.0 t", "South depot", "Small", "In repair"));

  static final Map<String, String> COLORS =
      Map.of("confirmed", "#2563eb", "tentative", "#d97706", "on hire", "#059669");

  static final List<Booking> BOOKINGS =
      Collections.synchronizedList(
          new ArrayList<>(
              List.of(
                  new Booking("B-301", "V-01", 1, 5, "Moving day · Okafor", "on hire"),
                  new Booking("B-302", "V-01", 8, 4, "Harbour Events", "confirmed"),
                  new Booking("B-303", "V-02", 3, 9, "Greenleaf Catering", "confirmed"),
                  new Booking("B-304", "V-03", 2, 3, "Studio Kettle", "tentative"),
                  new Booking("B-305", "V-11", 1, 12, "Riverside Builders", "on hire"),
                  new Booking("B-306", "V-11", 15, 4, "Moving day · Lindgren", "confirmed"),
                  new Booking("B-307", "V-12", 5, 2, "Pop-up market", "tentative"),
                  new Booking("B-308", "V-12", 10, 7, "Harbour Events", "confirmed"))));

  @KPI
  @Label("Booked van-days")
  String booked = "";

  @KPI
  @Label("Fleet load")
  String load = "";

  @KPI
  @Label("Tentative")
  String tentative = "";

  @Label("")
  Callable<Component> board =
      () ->
          PlanningBoard.builder()
              .id("fleetPlanning")
              .from(FROM)
              .to(TO)
              .attributeColumns(List.of("Class", "State"))
              .resources(VANS)
              .blocks(BOOKINGS.stream().map(FleetPlanning::blockOf).toList())
              .selectActionId("openBooking")
              .moveActionId("moveBooking")
              .resizeActionId("moveBooking")
              .rangeSelectActionId("newBooking")
              .build();

  public FleetPlanning() {
    refreshFigures();
  }

  @Toolbar(buttonStyle = ButtonStyle.primary)
  @Label("New booking")
  public Message newBookingHint() {
    return Message.success("Drag across the free days of a van to book them");
  }

  @Action
  Object moveBooking(HttpRequest httpRequest) {
    var p = httpRequest.runActionRq().parameters();
    var booking = find(String.valueOf(p.get("_blockId")));
    if (booking == null) {
      return Message.error("That booking no longer exists");
    }
    var van = String.valueOf(p.get("_resourceId"));
    var start = LocalDate.parse(String.valueOf(p.get("_start")));
    var end = LocalDate.parse(String.valueOf(p.get("_end")));
    if (!bookable(van, start, end)) {
      return List.of(new State(this), Message.error("Pick a van and days on the board"));
    }
    if (overlaps(booking.id, van, start, end)) {
      // the model is unchanged: the re-render snaps the bar back
      return List.of(new State(this), Message.error("Van " + van + " is taken on those days"));
    }
    booking.van = van;
    booking.start = start;
    booking.end = end;
    refreshFigures();
    return List.of(
        new State(this),
        Message.success(booking.customer + " → " + van + ", " + start + " – " + end));
  }

  @Action
  Object newBooking(HttpRequest httpRequest) {
    var p = httpRequest.runActionRq().parameters();
    var van = String.valueOf(p.get("_resourceId"));
    var start = LocalDate.parse(String.valueOf(p.get("_start")));
    var end = LocalDate.parse(String.valueOf(p.get("_end")));
    if (!bookable(van, start, end)) {
      return Message.error("Pick a van and days on the board");
    }
    if (overlaps(null, van, start, end)) {
      return Message.error("Van " + van + " is taken on those days");
    }
    var booking = new Booking("B-" + (310 + BOOKINGS.size()), van, 1, 1, "New booking", "tentative");
    booking.start = start;
    booking.end = end;
    BOOKINGS.add(booking);
    refreshFigures();
    return List.of(new State(this), Message.success("Tentative booking on " + van));
  }

  @Action
  Object openBooking(HttpRequest httpRequest) {
    var booking = find(String.valueOf(httpRequest.runActionRq().parameters().get("_blockId")));
    return booking == null
        ? Message.error("That booking no longer exists")
        : new Message(
            booking.id + " · " + booking.customer + " · " + booking.van + " · " + booking.start
                + " – " + booking.end + " · " + booking.status);
  }

  void refreshFigures() {
    long days =
        BOOKINGS.stream()
            .mapToLong(
                b ->
                    Math.max(
                        0,
                        ChronoUnit.DAYS.between(
                                b.start.isBefore(FROM) ? FROM : b.start,
                                (b.end.isAfter(TO) ? TO : b.end).plusDays(1))))
            .sum();
    long capacity = VANS.size() * (ChronoUnit.DAYS.between(FROM, TO) + 1);
    booked = days + " of " + capacity;
    load = Math.round(100.0 * days / capacity) + " %";
    tentative = String.valueOf(BOOKINGS.stream().filter(b -> "tentative".equals(b.status)).count());
  }

  static PlanningResource van(String id, String label, String depot, String size, String state) {
    return PlanningResource.builder()
        .id(id)
        .label(label)
        .group(depot)
        .attributes(List.of(size, state))
        .build();
  }

  static PlanningBlock blockOf(Booking b) {
    return PlanningBlock.builder()
        .id(b.id)
        .resourceId(b.van)
        .start(b.start)
        .end(b.end)
        .label(b.customer)
        .color(COLORS.get(b.status))
        .status(b.status)
        .summary(b.id + " · " + b.customer + "\n" + b.start + " – " + b.end + " · " + b.status)
        .build();
  }

  static Booking find(String id) {
    return BOOKINGS.stream().filter(b -> Objects.equals(b.id, id)).findFirst().orElse(null);
  }

  /** The board only sends vans and days it shows; a request can say anything. */
  static boolean bookable(String van, LocalDate start, LocalDate end) {
    return VANS.stream().anyMatch(v -> v.id().equals(van))
        && !end.isBefore(start)
        && !end.isBefore(FROM)
        && !start.isAfter(TO);
  }

  static boolean overlaps(String exceptId, String van, LocalDate start, LocalDate end) {
    return BOOKINGS.stream()
        .anyMatch(
            b ->
                !Objects.equals(b.id, exceptId)
                    && b.van.equals(van)
                    && !b.end.isBefore(start)
                    && !b.start.isAfter(end));
  }
}
