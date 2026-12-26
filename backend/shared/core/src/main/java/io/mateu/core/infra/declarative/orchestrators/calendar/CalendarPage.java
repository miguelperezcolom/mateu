package io.mateu.core.infra.declarative.orchestrators.calendar;

import io.mateu.uidl.annotations.Colspan;
import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Calendar;
import io.mateu.uidl.data.CalendarDay;
import io.mateu.uidl.data.CalendarEvent;
import io.mateu.uidl.data.CalendarView;
import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.Trigger;
import io.mateu.uidl.fluent.TriggersSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;

/**
 * Calendar page (the Oracle Redwood "Calendar" template): a full calendar with the page's calendar
 * toolbar — previous/next chevrons, a <i>Today</i> button, the view switcher and an optional
 * primary <i>+ Create</i> button — over the calendar, where clicking an event <b>acts on it</b>
 * (typically navigating to its detail). Navigation re-runs {@link #events} for the newly displayed
 * period, so events can be fetched per month from the backend.
 *
 * <p>Extend it, implement {@link #events} and {@link #actionOn}, and route the class with
 * {@code @UI}. {@link #initialMonth} defaults to the current month; {@link #showCreate} and {@link
 * #createAction} enable the create flow. {@link #views} enables the week, day and list views (the
 * chevrons then step by the view's period); {@link #days} puts a label and a tone in each date's
 * cell (the availability of a hotel's Property Calendar) and {@link #daysClickable} + {@link
 * #actionOnDay} make the cells themselves act.
 *
 * <p>Since 3.4 {@link #views} may also list the {@code year} view (the chevrons step by a year; a
 * click on a day or a month drills into it) and the rolling windows {@code rolling} and {@code
 * past}, sized by {@link #rollingDays} and {@link #pastDays} (the chevrons step by the window).
 */
public abstract class CalendarPage implements io.mateu.core.domain.RequestBound, TriggersSupplier {

  @Hidden public LocalDate _month;

  @Hidden public String _eventId;

  @Hidden public String _view;

  @Colspan(2)
  @Label("")
  public Callable<Component> _calendar = this::build;

  // ── Developer API ─────────────────────────────────────────────────────────

  /** The events of the displayed month (any day of it, for the grid to place them). */
  protected abstract List<CalendarEvent> events(LocalDate month, HttpRequest httpRequest);

  /**
   * What clicking an event does — typically a {@code URI} to navigate to its detail, or any other
   * Mateu action result.
   */
  protected abstract Object actionOn(CalendarEvent event, HttpRequest httpRequest);

  /** The initially displayed month. Default: the current month. */
  protected LocalDate initialMonth() {
    return LocalDate.now();
  }

  /** Whether the primary "+ Create" button shows in the toolbar. Default: false. */
  protected boolean showCreate() {
    return false;
  }

  /** What the "+ Create" button does (required when {@link #showCreate} is true). */
  protected Object createAction(HttpRequest httpRequest) {
    return null;
  }

  /**
   * The views the user can switch between; the first one is the initial view. Default: the month
   * view only (no switcher).
   */
  @Experimental("calendar views (since 3.0)")
  protected List<CalendarView> views() {
    return List.of(CalendarView.month);
  }

  /** A label and a tone for each date's cell, from {@code from} to {@code to} (inclusive). */
  @Experimental("calendar views (since 3.0)")
  protected List<CalendarDay> days(LocalDate from, LocalDate to, HttpRequest httpRequest) {
    return List.of();
  }

  /** Whether the date cells themselves are clickable ({@link #actionOnDay}). Default: false. */
  @Experimental("calendar views (since 3.0)")
  protected boolean daysClickable() {
    return false;
  }

  /** How many days the {@code rolling} view shows, starting at the anchor date. Default: 30. */
  @Experimental("calendar year and rolling views (since 3.4)")
  protected int rollingDays() {
    return 30;
  }

  /** How many days the {@code past} view shows, ending at the anchor date. Default: 30. */
  @Experimental("calendar year and rolling views (since 3.4)")
  protected int pastDays() {
    return 30;
  }

  /** What clicking a date's cell does — e.g. open that day's availability. */
  @Experimental("calendar views (since 3.0)")
  protected Object actionOnDay(LocalDate date, HttpRequest httpRequest) {
    return null;
  }

  // ── Wiring ────────────────────────────────────────────────────────────────

  // the request of the call being served: wiring, not state — transient keeps it off the wire
  private transient HttpRequest currentRequest;

  /** The request being served, handed over before the tree is built (see {@code RequestBound}). */
  @Internal
  @Override
  public void bindRequest(HttpRequest httpRequest) {
    currentRequest = httpRequest;
  }

  private LocalDate currentMonth() {
    return _month != null ? _month : initialMonth();
  }

  private List<CalendarView> allowedViews() {
    return views().isEmpty() ? List.of(CalendarView.month) : views();
  }

  private int windowOf(int days) {
    return Math.max(1, days);
  }

  private CalendarView currentView() {
    var allowed = allowedViews();
    if (_view != null) {
      for (var view : allowed) {
        if (view.name().equals(_view)) {
          return view;
        }
      }
    }
    return allowed.get(0);
  }

  /** The first and last date of the period the current view shows. */
  private LocalDate[] period(CalendarView view, LocalDate anchor) {
    return switch (view) {
      case day -> new LocalDate[] {anchor, anchor};
      case week -> {
        var monday = anchor.with(DayOfWeek.MONDAY);
        yield new LocalDate[] {monday, monday.plusDays(6)};
      }
      case year ->
          new LocalDate[] {anchor.withDayOfYear(1), anchor.withMonth(12).withDayOfMonth(31)};
      case rolling -> new LocalDate[] {anchor, anchor.plusDays(windowOf(rollingDays()) - 1L)};
      case past -> new LocalDate[] {anchor.minusDays(windowOf(pastDays()) - 1L), anchor};
      default ->
          new LocalDate[] {anchor.withDayOfMonth(1), anchor.withDayOfMonth(anchor.lengthOfMonth())};
    };
  }

  /**
   * The events of the period, one {@link #events} call per month it touches, keyed by the id each
   * travels with: an event without one is given an id made of all it says, so the click that comes
   * back names it and no other. An event answered for several months is there once; events a single
   * month answers that are alike in everything are all there.
   */
  private Map<String, CalendarEvent> eventsOf(
      LocalDate from, LocalDate to, HttpRequest httpRequest) {
    Map<String, CalendarEvent> byId = new LinkedHashMap<>();
    for (var month = from.withDayOfMonth(1); !month.isAfter(to); month = month.plusMonths(1)) {
      Map<String, Integer> alike = new HashMap<>();
      for (var event : events(month, httpRequest)) {
        var id = event.id();
        if (id == null) {
          var said = saidBy(event);
          id = idOf(said, alike.merge(said, 1, Integer::sum));
        }
        byId.putIfAbsent(id, event);
      }
    }
    return byId;
  }

  private static String saidBy(CalendarEvent event) {
    var said = new StringBuilder();
    for (var part :
        new Object[] {
          event.title(),
          event.date(),
          event.endDate(),
          event.startTime(),
          event.endTime(),
          event.color(),
          event.actionId()
        }) {
      var text = part == null ? null : String.valueOf(part);
      // each part with its length, so no two events read the same by moving text between parts
      said.append(text == null ? -1 : text.length()).append(':').append(text).append(';');
    }
    return said.toString();
  }

  private static String idOf(String said, int occurrence) {
    return "event-" + UUID.nameUUIDFromBytes((said + occurrence).getBytes(StandardCharsets.UTF_8));
  }

  private Component build() {
    var anchor = currentMonth();
    var view = currentView();
    var period = period(view, anchor);
    var events =
        eventsOf(period[0], period[1], currentRequest).entrySet().stream()
            .map(
                entry -> {
                  var event = entry.getValue();
                  return CalendarEvent.builder()
                      .id(entry.getKey())
                      .title(event.title())
                      .date(event.date())
                      .endDate(event.endDate())
                      .startTime(event.startTime())
                      .endTime(event.endTime())
                      .color(event.color())
                      .actionId("openCalendarEvent")
                      .build();
                })
            .toList();
    List<Component> toolbarButtons =
        new ArrayList<>(
            List.of(
                new Button("‹", "previousCalendarMonth"),
                new Button(
                    io.mateu.core.infra.declarative.BuiltInTexts.translate("Today", currentRequest),
                    "goCalendarToday"),
                new Button("›", "nextCalendarMonth")));
    if (views().size() > 1) {
      for (var option : views()) {
        toolbarButtons.add(
            Button.builder()
                .label(viewLabel(option))
                .actionId("switchCalendarView")
                .parameters(Map.of("_view", option.name()))
                .buttonStyle(option == view ? ButtonStyle.primary : null)
                .build());
      }
    }
    if (showCreate()) {
      toolbarButtons.add(
          Button.builder()
              .label(
                  io.mateu.core.infra.declarative.BuiltInTexts.translate(
                      "+ Create", currentRequest))
              .actionId("createCalendarEvent")
              .buttonStyle(ButtonStyle.primary)
              .build());
    }
    var toolbar =
        HorizontalLayout.builder()
            .spacing(true)
            .wrap(true)
            .style("align-items: center;")
            .content(toolbarButtons)
            .build();
    return VerticalLayout.builder()
        .content(
            List.of(
                toolbar,
                Calendar.builder()
                    .month(anchor)
                    .events(events)
                    .view(view)
                    .days(days(period[0], period[1], currentRequest))
                    .dayActionId(daysClickable() ? "openCalendarDay" : null)
                    .rollingDays(windowOf(rollingDays()))
                    .pastDays(windowOf(pastDays()))
                    .viewActionId(views().size() > 1 ? "switchCalendarView" : null)
                    .build()))
        .fullWidth(true)
        .spacing(true)
        .build();
  }

  /** The view switcher's labels: built-in English texts, through the app's translator. */
  private String viewLabel(CalendarView view) {
    var english =
        switch (view) {
          case month -> "Month";
          case week -> "Week";
          case day -> "Day";
          case list -> "List";
          case year -> "Year";
          case rolling -> "Next " + windowOf(rollingDays()) + " days";
          case past -> "Past " + windowOf(pastDays()) + " days";
        };
    return io.mateu.core.infra.declarative.BuiltInTexts.translate(english, currentRequest);
  }

  /**
   * One step of the current view: a month, a week, a day, a year, or the rolling window's length
   * (the list view steps by month).
   */
  private LocalDate step(LocalDate anchor, int direction) {
    return switch (currentView()) {
      case week -> anchor.plusWeeks(direction);
      case day -> anchor.plusDays(direction);
      case year -> anchor.plusYears(direction);
      case rolling -> anchor.plusDays((long) direction * windowOf(rollingDays()));
      case past -> anchor.plusDays((long) direction * windowOf(pastDays()));
      default -> anchor.plusMonths(direction);
    };
  }

  @io.mateu.uidl.annotations.Action
  public Object previousCalendarMonth(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    _month = step(currentMonth(), -1);
    return this;
  }

  @io.mateu.uidl.annotations.Action
  public Object nextCalendarMonth(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    _month = step(currentMonth(), 1);
    return this;
  }

  @io.mateu.uidl.annotations.Action
  public Object goCalendarToday(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    _month = LocalDate.now();
    return this;
  }

  /**
   * Moves the displayed period to the one holding {@code _date} (an ISO date, {@code 2027-03-10}):
   * what a renderer's date picker in the calendar's title dispatches. An unparseable date leaves
   * the period as it is.
   */
  @io.mateu.uidl.annotations.Action
  @Experimental("calendar date jump (since 3.0)")
  public Object goCalendarToDate(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    var date = httpRequest.runActionRq().parameters().get("_date");
    if (date != null) {
      try {
        _month = LocalDate.parse(String.valueOf(date));
      } catch (java.time.format.DateTimeParseException e) {
        // a garbled date from the client: stay where we are
      }
    }
    return this;
  }

  @io.mateu.uidl.annotations.Action
  @Experimental("calendar views (since 3.0)")
  public Object switchCalendarView(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    var parameters = httpRequest.runActionRq().parameters();
    var requested = parameters.get("_view");
    if (requested != null) {
      var allowed = allowedViews().stream().map(CalendarView::name).toList();
      var name = String.valueOf(requested);
      // a drill-down from the year view asks for the day: a page without it shows the month
      if (!allowed.contains(name) && "day".equals(name)) {
        name = "month";
      }
      if (allowed.contains(name)) {
        _view = name;
      }
    }
    // a drill-down carries the date it drills into (an ISO date); a garbled one is ignored
    if (parameters.get("_date") != null) {
      try {
        _month = LocalDate.parse(String.valueOf(parameters.get("_date")));
      } catch (java.time.format.DateTimeParseException e) {
        // stay where we are
      }
    }
    return this;
  }

  @io.mateu.uidl.annotations.Action
  public Object openCalendarEvent(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    if (httpRequest.runActionRq().parameters().get("_clickedEvent") instanceof Map<?, ?> clicked) {
      // a click that names no event must not open the one clicked before
      _eventId = clicked.get("id") != null ? String.valueOf(clicked.get("id")) : null;
    }
    var period = period(currentView(), currentMonth());
    var event = _eventId == null ? null : eventsOf(period[0], period[1], httpRequest).get(_eventId);
    return event != null ? actionOn(event, httpRequest) : this;
  }

  @io.mateu.uidl.annotations.Action
  @Experimental("calendar views (since 3.0)")
  public Object openCalendarDay(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    var date = httpRequest.runActionRq().parameters().get("_date");
    if (date == null) {
      return this;
    }
    var result = actionOnDay(LocalDate.parse(String.valueOf(date)), httpRequest);
    return result != null ? result : this;
  }

  @io.mateu.uidl.annotations.Action
  public Object createCalendarEvent(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    var result = createAction(httpRequest);
    return result != null ? result : this;
  }

  @Override
  public List<Trigger> triggers(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    return List.of();
  }
}
