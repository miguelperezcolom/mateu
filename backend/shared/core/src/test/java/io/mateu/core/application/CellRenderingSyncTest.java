package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.CrudlDto;
import io.mateu.dtos.GridColumnDto;
import io.mateu.dtos.IconSpecDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.ToneRuleDto;
import io.mateu.uidl.annotations.Aggregate;
import io.mateu.uidl.annotations.GroupBy;
import io.mateu.uidl.annotations.GroupDisplay;
import io.mateu.uidl.annotations.IconFor;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Summary;
import io.mateu.uidl.annotations.SummaryPosition;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.ToneWhen;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.AggregateFunction;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.ListingSummaryBand;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.SummaryLine;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Dense back-office listings (wave 1 §2–§3): icons by value ({@code @IconFor}), cell and row tones
 * by rule ({@code @ToneWhen}), parent-span grouping ({@code @GroupBy(display = SPAN)}) on the
 * listing's metadata, and the summary band ({@code @Summary(by)}) that travels with every search —
 * so it follows the filters, one line per key.
 */
class CellRenderingSyncTest {

  @Summary(by = "currency")
  @ToneWhen(expr = "row.amount < 0", tone = "danger")
  public static class OrderLine implements Identifiable {
    String id;

    @GroupBy(
        display = GroupDisplay.SPAN,
        columns = {"orderRef", "customer"})
    String orderRef;

    String customer;

    @IconFor(value = "HOTEL", icon = "vaadin:bed", label = "Hotel")
    @IconFor(value = "FLIGHT", icon = "vaadin:airplane", tone = "info")
    String type;

    String currency;

    @ToneWhen(expr = "row.amount < 0", tone = "danger")
    @Stereotype(FieldStereotype.money)
    @Aggregate(AggregateFunction.sum)
    double amount;

    @Aggregate(AggregateFunction.count)
    String invoice;

    public OrderLine() {}

    OrderLine(
        String id,
        String orderRef,
        String customer,
        String type,
        String currency,
        double amount,
        String invoice) {
      this.id = id;
      this.orderRef = orderRef;
      this.customer = customer;
      this.type = type;
      this.currency = currency;
      this.amount = amount;
      this.invoice = invoice;
    }

    @Override
    public String id() {
      return id;
    }

    @Override
    public String toString() {
      return id + " " + orderRef + " " + customer + " " + type + " " + currency;
    }
  }

  static final List<OrderLine> LINES = new ArrayList<>();

  @UI("/order-lines")
  @Title("Order lines")
  public static class OrderLinesCrud extends AutoCrud<OrderLine> {
    @Override
    public CrudStore<OrderLine> store() {
      return new CrudStore<>() {
        @Override
        public Optional<OrderLine> findById(String id) {
          return LINES.stream().filter(line -> line.id().equals(id)).findFirst();
        }

        @Override
        public String save(OrderLine entity) {
          LINES.add(entity);
          return entity.id;
        }

        @Override
        public List<OrderLine> findAll() {
          return LINES;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {
          LINES.removeIf(line -> selectedIds.contains(line.id()));
        }
      };
    }
  }

  /** A row of a custom listing that returns no band: Mateu computes it from the returned rows. */
  @Summary(by = "currency", position = SummaryPosition.BOTTOM)
  public record Payment(String id, String currency, @Aggregate(AggregateFunction.sum) int amount) {}

  @UI("/payments")
  @Title("Payments")
  public static class PaymentsListing implements io.mateu.uidl.interfaces.Listing<Payment> {
    @Override
    public ListingData<Payment> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(
          new Payment("1", "EUR", 10), new Payment("2", "USD", 5), new Payment("3", "eur", 7));
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(OrderLinesCrud.class, PaymentsListing.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void seed() {
    LINES.clear();
    LINES.add(new OrderLine("1", "A-1", "Ann", "HOTEL", "EUR", 100.0, "F-1"));
    LINES.add(new OrderLine("2", "A-1", "Ann", "FLIGHT", "EUR", 50.0, "F-2"));
    LINES.add(new OrderLine("3", "B-2", "Bob", "HOTEL", "USD", 70.0, "F-3"));
    LINES.add(new OrderLine("4", "C-3", "Cid", "HOTEL", "EUR", -20.0, null));
  }

  private io.mateu.dtos.UIIncrementDto run(
      String route, Class<?> type, String actionId, Map<String, Object> state) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(route)
            .serverSideType(type.getName())
            .actionId(actionId)
            .initiatorComponentId("c1_app")
            .componentState(state)
            .build());
  }

  static CrudlDto findCrudl(Object component) {
    if (component instanceof io.mateu.dtos.ClientSideComponentDto client) {
      if (client.metadata() instanceof CrudlDto crudl) return crudl;
      for (var child : client.children()) {
        var found = findCrudl(child);
        if (found != null) return found;
      }
    }
    if (component instanceof io.mateu.dtos.ServerSideComponentDto server) {
      for (var child : server.children()) {
        var found = findCrudl(child);
        if (found != null) return found;
      }
    }
    return null;
  }

  private static Map<String, GridColumnDto> columns(CrudlDto crudl) {
    var byId = new HashMap<String, GridColumnDto>();
    crudl
        .columns()
        .forEach(
            column -> {
              if (column instanceof io.mateu.dtos.ClientSideComponentDto client
                  && client.metadata() instanceof GridColumnDto gridColumn) {
                byId.put(gridColumn.id(), gridColumn);
              }
            });
    return byId;
  }

  @SuppressWarnings("unchecked")
  private ListingData<?> search(String route, Class<?> type, Map<String, Object> state) {
    var increment = run(route, type, "search", state);
    var data = (Map<String, Object>) increment.fragments().get(0).data();
    return (ListingData<?>) data.get("crud");
  }

  // ── §2 cells ────────────────────────────────────────────────────────────────

  @Test
  void aColumnCarriesItsIconsByValueAndItsToneRules() {
    var crudl =
        findCrudl(
            run("/order-lines", OrderLinesCrud.class, "", Map.of()).fragments().get(0).component());
    var byId = columns(crudl);
    assertThat(byId.get("type").icons())
        .containsEntry("HOTEL", new IconSpecDto("vaadin:bed", null, "Hotel"))
        .containsEntry("FLIGHT", new IconSpecDto("vaadin:airplane", "info", null));
    assertThat(byId.get("amount").toneWhen())
        .containsExactly(new ToneRuleDto("row.amount < 0", "danger"));
    // a column without them keeps its wire as it was
    assertThat(byId.get("customer").icons()).isNull();
    assertThat(byId.get("customer").toneWhen()).isNull();
  }

  @Test
  void theListingCarriesItsRowRulesAndItsSpanGrouping() {
    var crudl =
        findCrudl(
            run("/order-lines", OrderLinesCrud.class, "", Map.of()).fragments().get(0).component());
    assertThat(crudl.rowToneWhen()).containsExactly(new ToneRuleDto("row.amount < 0", "danger"));
    assertThat(crudl.groupBy()).isEqualTo("orderRef");
    assertThat(crudl.groupDisplay()).isEqualTo("span");
    assertThat(crudl.groupColumns()).containsExactly("orderRef", "customer");
    // the band is drawn on top (the default): no position on the wire
    assertThat(crudl.summaryPosition()).isNull();
  }

  // ── §3 summary band ─────────────────────────────────────────────────────────

  @Test
  void theSummaryBandHasOneLinePerKeyOverTheWholeFilteredSet() {
    var listing =
        search(
            "/order-lines", OrderLinesCrud.class, Map.of("page", 0, "size", 1, "searchText", ""));
    assertThat(listing.page().content()).hasSize(1);
    ListingSummaryBand band = listing.summary();
    assertThat(band.lines()).extracting(SummaryLine::label).containsExactly("EUR", "USD");
    var eur = band.lines().get(0);
    assertThat(eur.values()).hasSize(2);
    assertThat(eur.values().get(0).label()).isEqualTo("Amount");
    assertThat(eur.values().get(0).value()).isEqualTo(130.0);
    assertThat(eur.values().get(0).dataType()).isEqualTo("money");
    assertThat(eur.values().get(1).label()).isEqualTo("Invoice");
    assertThat(eur.values().get(1).value()).isEqualTo(2L);
    assertThat(eur.values().get(1).dataType()).isEqualTo("integer");
  }

  @Test
  void theSummaryBandFollowsTheFilters() {
    var listing =
        search(
            "/order-lines",
            OrderLinesCrud.class,
            Map.of("page", 0, "size", 10, "searchText", "Ann"));
    assertThat(listing.summary().lines()).extracting(SummaryLine::label).containsExactly("EUR");
    assertThat(listing.summary().lines().get(0).values().get(0).value()).isEqualTo(150.0);
  }

  @Test
  void aCustomListingGetsItsBandFromTheRowsItReturned() {
    var listing = search("/payments", PaymentsListing.class, Map.of("page", 0, "size", 10));
    // keys are grouped case-insensitively in order, as CrudStore.summaries does
    assertThat(listing.summary().lines())
        .extracting(SummaryLine::label)
        .containsExactly("EUR", "eur", "USD");
    assertThat(listing.summary().lines().get(2).values().get(0).value()).isEqualTo(5.0);
    assertThat(listing.summary().lines().get(2).values().get(0).dataType()).isEqualTo("integer");
    var crudl =
        findCrudl(
            run("/payments", PaymentsListing.class, "", Map.of()).fragments().get(0).component());
    assertThat(crudl.summaryPosition()).isEqualTo("bottom");
  }
}
