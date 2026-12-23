package io.mateu.mdd.redwoodshowcase.ui.multiunit;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Colspan;
import io.mateu.uidl.annotations.FormLayout;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.PageWidth;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Badge;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonSize;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.CardVariant;
import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.TextContainer;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Callable;

/**
 * The «Multi-unit search with alternatives» template, the call-centre screen: one request (where,
 * when, how many) searched across ALL the units at once; each unit answers with what it can sell —
 * and when it cannot, with ALTERNATIVES the agent can offer on the phone (the same unit a day
 * earlier or later, another unit type) instead of a dead "not available". Picking an option puts it
 * on hold; an alternative re-runs the search with its dates. Documented in
 * doc/…/ux-patterns/multi-unit-search.md; the same screen in YAML is the gallery page
 * tpl-multi-unit-search.
 */
@UI("/multi-unit-search-demo")
@Overline("Reservations")
@Title("Availability across properties")
@PageWidth(PageWidthStyle.FULL_WIDTH)
@FormLayout(columns = 4)
public class MultiUnitSearch {

  public enum Area {
    ANY,
    CITY,
    COAST,
    MOUNTAINS
  }

  public enum UnitType {
    STUDIO("Studio", 2, 95),
    ONE_BEDROOM("1-bedroom", 3, 130),
    TWO_BEDROOM("2-bedroom", 5, 180);

    final String label;
    final int sleeps;
    final int nightly;

    UnitType(String label, int sleeps, int nightly) {
      this.label = label;
      this.sleeps = sleeps;
      this.nightly = nightly;
    }
  }

  /** A property of the group; {@code factor} scales its prices. */
  record Property(String code, String name, Area area, double factor, int seed) {}

  static final List<Property> PROPERTIES =
      List.of(
          new Property("HBR", "Harbour Apartments", Area.COAST, 1.15, 3),
          new Property("OLD", "Old Town Suites", Area.CITY, 1.0, 7),
          new Property("BCH", "Beach Club", Area.COAST, 1.3, 11),
          new Property("HIL", "Hillside Lodge", Area.MOUNTAINS, 0.9, 5),
          new Property("CEN", "Central Residences", Area.CITY, 1.1, 2));

  static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("EEE d MMM", Locale.ENGLISH);

  // ── the request ─────────────────────────────────────────────────────────────────────────

  @Section("Request")
  Area area = Area.ANY;

  @Section("Request")
  @NotNull
  LocalDate arrival = LocalDate.of(2027, 3, 12);

  @Section("Request")
  @Min(1)
  @Max(14)
  int nights = 3;

  @Section("Request")
  @Min(1)
  @Max(5)
  int guests = 2;

  @KPI
  @Label("Properties searched")
  int searched;

  @KPI
  @Label("Can sell")
  int canSell;

  @KPI
  @Label("On hold")
  int onHold;

  public MultiUnitSearch() {
    runSearch();
  }

  @Section("Results")
  @Colspan(4)
  @Label("")
  Callable<Component> results =
      () ->
          VerticalLayout.builder()
              .spacing(true)
              .content(
                  PROPERTIES.stream()
                      .filter(p -> area == Area.ANY || p.area() == area)
                      .sorted((a, b) -> Boolean.compare(offers(a).isEmpty(), offers(b).isEmpty()))
                      .map(this::propertyCard)
                      .toList())
              .build();

  /** Options put on hold during the call ("HBR · 1-bedroom · Fri 12 Mar, 3 nights"). */
  @Section("On hold during this call")
  @Colspan(4)
  @Label("")
  @ReadOnly
  List<String> holds = new ArrayList<>();

  // ── availability (a deterministic demo source) ──────────────────────────────────────────

  /** A sold-out window: {@code type} (null = every type) of a property has nothing left. */
  record SoldOut(String property, UnitType type, LocalDate from, LocalDate to) {}

  static final List<SoldOut> SOLD_OUT =
      List.of(
          new SoldOut("HBR", null, LocalDate.of(2027, 3, 13), LocalDate.of(2027, 3, 14)),
          new SoldOut("BCH", null, LocalDate.of(2027, 3, 11), LocalDate.of(2027, 3, 16)),
          new SoldOut("OLD", UnitType.TWO_BEDROOM, LocalDate.of(2027, 3, 1), LocalDate.of(2027, 3, 31)),
          new SoldOut("CEN", UnitType.STUDIO, LocalDate.of(2027, 3, 10), LocalDate.of(2027, 3, 20)));

  /** Units of {@code type} left at {@code p} on {@code day}: a base stock minus sold-out windows. */
  static int left(Property p, UnitType type, LocalDate day) {
    for (var s : SOLD_OUT) {
      if (s.property().equals(p.code())
          && (s.type() == null || s.type() == type)
          && !day.isBefore(s.from())
          && !day.isAfter(s.to())) {
        return 0;
      }
    }
    return 1 + (p.seed() + type.ordinal() * 3 + day.getDayOfMonth() % 2) % 5;
  }

  /** Units left for every night of the stay: the smallest night. */
  static int leftForStay(Property p, UnitType type, LocalDate arrival, int nights) {
    var min = Integer.MAX_VALUE;
    for (var i = 0; i < nights; i++) {
      min = Math.min(min, left(p, type, arrival.plusDays(i)));
    }
    return min;
  }

  record Offer(UnitType type, int left, long total) {}

  List<Offer> offers(Property p) {
    var list = new ArrayList<Offer>();
    for (var type : UnitType.values()) {
      if (type.sleeps < guests) {
        continue;
      }
      var left = leftForStay(p, type, arrival, nights);
      if (left > 0) {
        list.add(new Offer(type, left, Math.round(type.nightly * p.factor() * nights)));
      }
    }
    return list;
  }

  /** When nothing fits: the same property up to three days earlier or later (the first two). */
  List<LocalDate> alternativeDates(Property p) {
    var list = new ArrayList<LocalDate>();
    for (var shift : new int[] {-1, 1, -2, 2, -3, 3}) {
      var day = arrival.plusDays(shift);
      for (var type : UnitType.values()) {
        if (type.sleeps >= guests && leftForStay(p, type, day, nights) > 0) {
          list.add(day);
          break;
        }
      }
      if (list.size() == 2) {
        break;
      }
    }
    return list;
  }

  // ── the results ─────────────────────────────────────────────────────────────────────────

  Component propertyCard(Property p) {
    var offers = offers(p);
    var rows = new ArrayList<Component>();
    if (offers.isEmpty()) {
      rows.add(new Text("Nothing for " + guests + " guests on these dates."));
      var alternatives = new ArrayList<Component>();
      for (var day : alternativeDates(p)) {
        alternatives.add(
            Button.builder()
                .label("Try arriving " + day.format(DAY))
                .buttonStyle(ButtonStyle.secondary)
                .size(ButtonSize.small)
                .actionId("tryDates")
                .parameters(Map.of("arrival", day.toString()))
                .build());
      }
      if (alternatives.isEmpty()) {
        rows.add(new Text("No alternative within three days."));
      } else {
        rows.add(HorizontalLayout.builder().spacing(true).content(alternatives).build());
      }
    } else {
      for (var o : offers) {
        rows.add(
            HorizontalLayout.builder()
                .spacing(true)
                .style("align-items: center;")
                .content(
                    List.of(
                        new Text(o.type().label + " · sleeps " + o.type().sleeps),
                        new Text("€ " + o.total() + " total"),
                        Badge.builder()
                            .text(o.left() == 1 ? "Last one" : o.left() + " left")
                            .color(o.left() <= 2 ? "warning" : "success")
                            .build(),
                        Button.builder()
                            .label("Hold")
                            .size(ButtonSize.small)
                            .actionId("hold")
                            .parameters(Map.of("property", p.code(), "type", o.type().name()))
                            .build()))
                .build());
      }
    }
    return Card.builder()
        .variants(List.of(CardVariant.outlined))
        .style("width: 100%;")
        .title(new Text(p.name(), TextContainer.h4))
        .subtitle(new Text(label(p.area()) + (offers.isEmpty() ? " · not available" : "")))
        .content(VerticalLayout.builder().spacing(true).content(rows).build())
        .build();
  }

  static String label(Area area) {
    return area.name().charAt(0) + area.name().substring(1).toLowerCase();
  }

  void runSearch() {
    searched = 0;
    canSell = 0;
    for (var p : PROPERTIES) {
      if (area != Area.ANY && p.area() != area) {
        continue;
      }
      searched++;
      if (!offers(p).isEmpty()) {
        canSell++;
      }
    }
    onHold = holds.size();
  }

  // ── actions ─────────────────────────────────────────────────────────────────────────────

  @Toolbar(buttonStyle = ButtonStyle.primary)
  public Object search() {
    runSearch();
    return this;
  }

  @Action
  public Object tryDates(HttpRequest httpRequest) {
    arrival = LocalDate.parse(String.valueOf(httpRequest.runActionRq().parameters().get("arrival")));
    runSearch();
    return List.of(this, Message.success("Searching arrival " + arrival.format(DAY)));
  }

  @Action
  public Object hold(HttpRequest httpRequest) {
    var params = httpRequest.runActionRq().parameters();
    var property =
        PROPERTIES.stream()
            .filter(p -> p.code().equals(String.valueOf(params.get("property"))))
            .findFirst()
            .orElseThrow();
    var type = UnitType.valueOf(String.valueOf(params.get("type")));
    // the button was drawn a while ago, and a request can name any unit: is it still on offer?
    if (offers(property).stream().noneMatch(o -> o.type() == type)) {
      return Message.error(type.label + " is no longer available at " + property.name());
    }
    holds.add(
        property.code()
            + " · "
            + type.label
            + " · "
            + arrival.format(DAY)
            + ", "
            + nights
            + " nights");
    runSearch();
    return List.of(
        this,
        Message.success(
            property.name() + ", " + type.label + " held for 15 minutes — read it back to the caller"));
  }
}
