package io.mateu.mdd.redwoodshowcase.ui.searchresults;

import io.mateu.core.infra.declarative.orchestrators.smartsearch.SmartSearchPage;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ColumnAction;
import io.mateu.uidl.data.ColumnActionGroup;
import io.mateu.uidl.data.DateRange;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;

/**
 * The «Search → results → row actions» template: the user finds records with a search bar and
 * typed filters (each applied filter folds into a removable chip), reads the results with their
 * status, and acts on ONE row from its own menu (track, reschedule, cancel with a question); what a
 * row offers depends on its state. Documented in doc/…/ux-patterns/search-results-row-actions.md; the
 * same screen in YAML is the gallery page tpl-search-results.
 */
@UI("/search-results-demo")
@Title("Shipments")
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class ShipmentSearch
    extends SmartSearchPage<ShipmentSearch.ShipmentFilters, ShipmentSearch.ShipmentRow> {

  public enum State {
    BOOKED,
    IN_TRANSIT,
    DELAYED,
    DELIVERED
  }

  @SuppressWarnings("unused")
  public static class ShipmentFilters {
    String customer;
    Set<State> states;
    DateRange eta;
  }

  public record ShipmentRow(
      String id,
      String customer,
      String destination,
      @Status(
              defaultStatus = StatusType.NONE,
              mappings = {
                @StatusMapping(from = "IN_TRANSIT", to = StatusType.INFO),
                @StatusMapping(from = "DELAYED", to = StatusType.WARNING),
                @StatusMapping(from = "DELIVERED", to = StatusType.SUCCESS)
              })
          State state,
      LocalDate eta,
      int parcels,
      ColumnActionGroup actions) {

    ShipmentRow(
        String id, String customer, String destination, State state, LocalDate eta, int parcels) {
      this(id, customer, destination, state, eta, parcels, actionsFor(state));
    }
  }

  /** A row offers only what its state allows: a delivered shipment cannot be rescheduled. */
  static ColumnActionGroup actionsFor(State state) {
    var done = state == State.DELIVERED;
    return new ColumnActionGroup(
        new ColumnAction[] {
          new ColumnAction("track", "Track"),
          new ColumnAction("reschedule", "Reschedule", done),
          ColumnAction.builder()
              .methodNameInCrud("cancelShipment")
              .label("Cancel shipment")
              .disabled(done)
              .disabledReason(done ? "Already delivered" : null)
              .confirm("Cancel shipment ${row.id}? The customer will be told.")
              .separatorBefore(true)
              .build()
        });
  }

  private static final List<ShipmentRow> SHIPMENTS =
      List.of(
          new ShipmentRow(
              "SH-5531", "Lindqvist Interiors", "Gothenburg", State.DELIVERED,
              LocalDate.of(2027, 1, 19), 31),
          new ShipmentRow(
              "SH-5602", "Lindqvist Interiors", "Gothenburg", State.IN_TRANSIT,
              LocalDate.of(2027, 2, 2), 12),
          new ShipmentRow(
              "SH-5610", "Casa Albero", "Valencia", State.DELAYED, LocalDate.of(2027, 1, 31), 7),
          new ShipmentRow(
              "SH-5617", "Nordhaus Living", "Hamburg", State.BOOKED, LocalDate.of(2027, 2, 9), 22),
          new ShipmentRow(
              "SH-5623", "Atelier Brume", "Lyon", State.IN_TRANSIT, LocalDate.of(2027, 2, 4), 5),
          new ShipmentRow(
              "SH-5629", "Casa Albero", "Valencia", State.BOOKED, LocalDate.of(2027, 2, 15), 16),
          new ShipmentRow(
              "SH-5634", "Oakridge Homes", "Leeds", State.DELIVERED, LocalDate.of(2027, 1, 27), 9),
          new ShipmentRow(
              "SH-5640", "Nordhaus Living", "Hamburg", State.DELAYED, LocalDate.of(2027, 2, 1),
              14));

  @Override
  protected String pageSubtitle() {
    return "Find a shipment by customer, state or arrival date, then act on it from its row";
  }

  @Override
  public ListingData<ShipmentRow> search(SearchRequest request, HttpRequest httpRequest) {
    var text = request.searchText() == null ? "" : request.searchText().toLowerCase();
    var filters = filters(request);
    return ListingData.from(
        SHIPMENTS.stream()
            .filter(
                s ->
                    text.isBlank()
                        || (s.id() + " " + s.customer() + " " + s.destination())
                            .toLowerCase()
                            .contains(text))
            .filter(
                s ->
                    filters == null
                        || filters.customer == null
                        || filters.customer.isBlank()
                        || s.customer().toLowerCase().contains(filters.customer.toLowerCase()))
            .filter(
                s ->
                    filters == null
                        || filters.states == null
                        || filters.states.isEmpty()
                        || filters.states.contains(s.state()))
            .filter(
                s ->
                    filters == null
                        || filters.eta == null
                        || filters.eta.isEmpty()
                        || filters.eta.contains(s.eta()))
            .toList());
  }

  public Message track(ShipmentRow row) {
    return Message.success(row.id() + " to " + row.destination() + " · arrives " + row.eta());
  }

  public Message reschedule(ShipmentRow row) {
    if (delivered(row)) {
      return Message.error("Already delivered");
    }
    return Message.success(row.id() + " moved to the next delivery slot");
  }

  public Message cancelShipment(ShipmentRow row) {
    if (delivered(row)) {
      return Message.error("Already delivered");
    }
    return Message.success(row.id() + " cancelled");
  }

  /**
   * The row comes back from the browser and a disabled entry is only drawn disabled: the action
   * looks the shipment up and decides on what the store says. An unknown one counts as done.
   */
  static boolean delivered(ShipmentRow row) {
    return SHIPMENTS.stream()
        .noneMatch(s -> s.id().equals(row.id()) && s.state() != State.DELIVERED);
  }
}
