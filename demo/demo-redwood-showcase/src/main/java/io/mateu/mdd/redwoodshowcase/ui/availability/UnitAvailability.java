package io.mateu.mdd.redwoodshowcase.ui.availability;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.PageWidth;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.MatrixCell;
import io.mateu.uidl.data.MatrixColumn;
import io.mateu.uidl.data.MatrixEditor;
import io.mateu.uidl.data.MatrixGrid;
import io.mateu.uidl.data.MatrixLegendItem;
import io.mateu.uidl.data.MatrixRow;
import io.mateu.uidl.data.MatrixSection;
import io.mateu.uidl.data.MatrixSelection;
import io.mateu.uidl.data.MatrixSelectionAction;
import io.mateu.uidl.data.MatrixSelectionMode;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.State;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The «Availability and restrictions calendar» template: what is left to sell, per product and
 * day, over the rules that govern the sale. Products (apartment types) down the side, days across;
 * a first section with the units still free (toned when few or none are left, each figure opens
 * the day), a second with the restrictions — a minimum stay edited in place, and stop-sell and
 * closed-to-arrival days marked. Select a range of days to stop or reopen the sale in one go.
 * Documented in doc/…/ux-patterns/availability-calendar.md; the same screen in YAML is the gallery
 * page tpl-availability-calendar.
 */
@UI("/availability-calendar-demo")
@Overline("Inventory")
@Title("Availability and restrictions · Harbour Apartments")
@PageWidth(PageWidthStyle.FULL_WIDTH)
public class UnitAvailability {

  static final LocalDate FROM = LocalDate.of(2027, 3, 1);
  static final int DAYS = 21;

  record UnitType(String id, String label, int units) {}

  static final List<UnitType> TYPES =
      List.of(
          new UnitType("STU", "Studio", 8),
          new UnitType("1BR", "One bedroom", 12),
          new UnitType("2BR", "Two bedrooms", 6),
          new UnitType("PH", "Penthouse", 2));

  /** Restrictions, keyed "type@date" (a static store shared by every request). */
  static final Map<String, Integer> MIN_STAY = new ConcurrentHashMap<>();

  static final Set<String> STOP_SELL = ConcurrentHashMap.newKeySet();

  static final Set<String> CLOSED_TO_ARRIVAL = ConcurrentHashMap.newKeySet();

  static {
    for (int d = 0; d < DAYS; d++) {
      var date = FROM.plusDays(d);
      var weekend = date.getDayOfWeek() == DayOfWeek.SATURDAY;
      for (var type : TYPES) {
        MIN_STAY.put(type.id() + "@" + date, weekend ? 2 : 1);
      }
    }
    STOP_SELL.add("PH@" + FROM.plusDays(12));
    STOP_SELL.add("PH@" + FROM.plusDays(13));
    CLOSED_TO_ARRIVAL.add("2BR@" + FROM.plusDays(5));
    CLOSED_TO_ARRIVAL.add("2BR@" + FROM.plusDays(6));
  }

  @Label("")
  Callable<Component> calendar = this::grid;

  MatrixGrid grid() {
    var dates = new ArrayList<LocalDate>();
    for (int d = 0; d < DAYS; d++) {
      dates.add(FROM.plusDays(d));
    }
    var columns =
        dates.stream()
            .map(
                d ->
                    new MatrixColumn(
                        d.toString(),
                        d.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.ENGLISH)
                            + " "
                            + d.getDayOfMonth(),
                        d.getMonth().getDisplayName(TextStyle.FULL, Locale.ENGLISH)
                            + " "
                            + d.getYear(),
                        weekend(d) ? "neutral" : null))
            .toList();
    var availability = new ArrayList<MatrixRow>();
    for (var type : TYPES) {
      availability.add(
          MatrixRow.builder()
              .id(type.id())
              .label(type.label() + " (" + type.units() + ")")
              .cells(dates.stream().map(d -> availabilityCell(type, d)).toList())
              .build());
    }
    var restrictions = new ArrayList<MatrixRow>();
    for (var type : TYPES) {
      restrictions.add(
          MatrixRow.builder()
              .id("min:" + type.id())
              .label(type.label() + " · minimum stay")
              .editable(true)
              .editor(MatrixEditor.integer(1, 14))
              .cells(dates.stream().map(d -> MatrixCell.of(MIN_STAY.get(type.id() + "@" + d))).toList())
              .build());
    }
    return MatrixGrid.builder()
        .id("availability")
        .rowHeaderLabel("Apartment type")
        .cellActionId("openDay")
        .editActionId("setMinStay")
        .selection(MatrixSelectionMode.range)
        .selectionActions(
            List.of(
                new MatrixSelectionAction("stopSell", "Stop sell", "lock"),
                new MatrixSelectionAction("openSale", "Open for sale", "unlock")))
        .legend(
            List.of(
                MatrixLegendItem.fill("Sold out or stopped", "danger"),
                MatrixLegendItem.fill("Two units or fewer", "warning"),
                MatrixLegendItem.mark("Closed to arrival", "info")))
        .columns(columns)
        .sections(
            List.of(
                MatrixSection.builder()
                    .id("free")
                    .title("Units left to sell")
                    .rows(availability)
                    .build(),
                MatrixSection.builder()
                    .id("rules")
                    .title("Restrictions")
                    .rows(restrictions)
                    .build()))
        .build();
  }

  static MatrixCell availabilityCell(UnitType type, LocalDate date) {
    var key = type.id() + "@" + date;
    var free = Math.max(0, type.units() - booked(type, date));
    var stopped = STOP_SELL.contains(key);
    var cta = CLOSED_TO_ARRIVAL.contains(key);
    return MatrixCell.builder()
        .value(stopped ? "×" : String.valueOf(free))
        .tone(stopped || free == 0 ? "danger" : free <= 2 ? "warning" : null)
        .mark(cta ? "info" : null)
        .link(true)
        .tooltip(
            stopped
                ? "Stop sell"
                : free + " of " + type.units() + " free" + (cta ? " · closed to arrival" : ""))
        .build();
  }

  /** Deterministic demo occupancy: busier at weekends and mid-month. */
  static int booked(UnitType type, LocalDate date) {
    var base = (date.getDayOfMonth() * 7 + type.id().length() * 3) % type.units();
    return Math.min(type.units(), base + (weekend(date) ? type.units() / 3 : 0));
  }

  static boolean weekend(LocalDate d) {
    return d.getDayOfWeek() == DayOfWeek.SATURDAY || d.getDayOfWeek() == DayOfWeek.SUNDAY;
  }

  @Action
  Object setMinStay(HttpRequest httpRequest) {
    var p = httpRequest.runActionRq().parameters();
    var key = String.valueOf(p.get("_rowId")).replaceFirst("^min:", "") + "@" + p.get("_columnId");
    var value = String.valueOf(p.get("_value"));
    // the editor's limits are the browser's: the action checks the cell and the number again
    if (!MIN_STAY.containsKey(key) || !value.matches("[1-9]|1[0-4]")) {
      return List.of(new State(this), Message.error("A minimum stay is 1 to 14 nights"));
    }
    var nights = Integer.parseInt(value);
    MIN_STAY.put(key, nights);
    return List.of(new State(this), Message.success("Minimum stay set to " + nights + " nights"));
  }

  @Action
  Object stopSell(HttpRequest httpRequest) {
    return toggleSale(httpRequest, true);
  }

  @Action
  Object openSale(HttpRequest httpRequest) {
    return toggleSale(httpRequest, false);
  }

  Object toggleSale(HttpRequest httpRequest, boolean stop) {
    var cells =
        MatrixSelection.from(httpRequest, "availability").stream()
            // only cells of the availability rows, on days the calendar has
            .filter(c -> MIN_STAY.containsKey(c.rowId() + "@" + c.columnId()))
            .toList();
    if (cells.isEmpty()) {
      return Message.warning("Select days in the «Units left to sell» rows");
    }
    for (var cell : cells) {
      var key = cell.rowId() + "@" + cell.columnId();
      if (stop) {
        STOP_SELL.add(key);
      } else {
        STOP_SELL.remove(key);
      }
    }
    return List.of(
        new State(this),
        Message.success((stop ? "Sale stopped on " : "Sale opened on ") + cells.size() + " day(s)"));
  }

  @Action
  Object openDay(HttpRequest httpRequest) {
    var p = httpRequest.runActionRq().parameters();
    var type =
        TYPES.stream().filter(t -> t.id().equals(p.get("_rowId"))).findFirst().orElse(null);
    if (type == null) {
      return Message.warning("Pick a figure in the «Units left to sell» rows");
    }
    if (!MIN_STAY.containsKey(type.id() + "@" + p.get("_columnId"))) {
      return Message.warning("Pick a day of the calendar");
    }
    var date = LocalDate.parse(String.valueOf(p.get("_columnId")));
    return new Message(
        type.label() + " · " + date + ": " + booked(type, date) + " booked of " + type.units()
            + ", minimum stay " + MIN_STAY.get(type.id() + "@" + date) + " night(s)");
  }
}
