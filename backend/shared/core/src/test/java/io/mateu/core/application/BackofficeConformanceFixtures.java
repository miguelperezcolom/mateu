package io.mateu.core.application;

import io.mateu.uidl.annotations.Aggregate;
import io.mateu.uidl.annotations.Frozen;
import io.mateu.uidl.annotations.FrozenEdge;
import io.mateu.uidl.annotations.GroupBy;
import io.mateu.uidl.annotations.GroupDisplay;
import io.mateu.uidl.annotations.IconFor;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Summary;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.ToneWhen;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.AggregateFunction;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.util.List;

/**
 * Fixtures of the wave-1 back-office cases (§2 cell rendering, §3 summary band): {@code
 * cell-icons-tones}, {@code group-span} and {@code summary-band}, and the 3.4 {@code
 * listing-frozen-columns}. The .NET, Python and TypeScript runners declare the same listings in
 * their own idiom.
 */
final class BackofficeConformanceFixtures {

  private BackofficeConformanceFixtures() {}

  // ── cell-icons-tones ────────────────────────────────────────────────────────

  @ToneWhen(expr = "row.amount < 0", tone = "danger")
  public record Shipment(
      String ref,
      @IconFor(value = "AIR", icon = "vaadin:airplane", label = "Air")
          @IconFor(value = "SEA", icon = "vaadin:boat", tone = "info")
          String mode,
      @ToneWhen(expr = "row.amount < 0", tone = "danger")
          @ToneWhen(expr = "row.amount > 1000", tone = "success")
          double amount) {}

  @UI("/conformance/cell-icons-tones")
  @Title("Shipments")
  public static class ShipmentsListing implements Listing<Shipment> {
    @Override
    public ListingData<Shipment> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(new Shipment("S-1", "AIR", 1200)));
    }
  }

  // ── group-span ──────────────────────────────────────────────────────────────

  public record OrderItem(
      @GroupBy(
              display = GroupDisplay.SPAN,
              columns = {"orderRef", "customer"})
          String orderRef,
      String customer,
      String item,
      int qty) {}

  @UI("/conformance/group-span")
  @Title("Order items")
  public static class OrderItemsListing implements Listing<OrderItem> {
    @Override
    public ListingData<OrderItem> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(new OrderItem("A-1", "Ann", "Room", 1)));
    }
  }

  // ── summary-band ────────────────────────────────────────────────────────────

  @Summary(by = "currency")
  public record Payment(
      String ref,
      String currency,
      @Stereotype(FieldStereotype.money) @Aggregate(AggregateFunction.sum) double amount,
      @Aggregate(AggregateFunction.count) String invoice) {}

  @UI("/conformance/summary-band")
  @Title("Payments")
  public static class PaymentsListing implements Listing<Payment> {
    @Override
    public ListingData<Payment> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(
          List.of(
              new Payment("P-1", "EUR", 10.5, "F-1"),
              new Payment("P-2", "USD", 4, null),
              new Payment("P-3", "EUR", 2, "F-3")));
    }
  }

  // ── listing-frozen-columns ──────────────────────────────────────────────────

  /** A wide order row: the customer is declared second, the total in the middle (3.4). */
  public record WideOrder(
      String ref,
      @Frozen String customer,
      String city,
      @Frozen(FrozenEdge.END) double total,
      String status) {}

  @UI("/conformance/listing-frozen-columns")
  @Title("Wide orders")
  public static class WideOrdersListing implements Listing<WideOrder> {
    @Override
    public ListingData<WideOrder> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(new WideOrder("O-1", "Ann", "Lyon", 120, "OPEN")));
    }
  }
}
