package io.mateu.core.application;

import io.mateu.uidl.annotations.Aggregate;
import io.mateu.uidl.annotations.Frozen;
import io.mateu.uidl.annotations.FrozenEdge;
import io.mateu.uidl.annotations.GroupBy;
import io.mateu.uidl.annotations.GroupDisplay;
import io.mateu.uidl.annotations.IconFor;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Summary;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.ToneWhen;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.AggregateFunction;
import io.mateu.uidl.data.Bar;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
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

  // ── status-field (3.4): a read-only @Status field reads as its badge ──────────────────────────

  public enum ShipmentState {
    OPEN,
    SHIPPED,
    LOST
  }

  /**
   * A read-only {@code @Status} field is a {@code status} field carrying its tones (every constant:
   * its mapping's, else the default's); the editable one next to it stays the select it was.
   */
  @UI("/conformance/status-field")
  @Title("Shipment")
  public static class ShipmentStatusForm {
    public String ref = "S-1";

    @ReadOnly
    @Status(
        mappings = {
          @StatusMapping(from = "SHIPPED", to = StatusType.SUCCESS),
          @StatusMapping(from = "LOST", to = StatusType.DANGER)
        },
        defaultStatus = StatusType.WARNING)
    public ShipmentState state = ShipmentState.SHIPPED;

    @Status(
        mappings = {
          @StatusMapping(from = "SHIPPED", to = StatusType.SUCCESS),
          @StatusMapping(from = "LOST", to = StatusType.DANGER)
        },
        defaultStatus = StatusType.WARNING)
    public ShipmentState next = ShipmentState.OPEN;
  }

  // ── lookup-column (3.4): a @Lookup column draws its label, the id stays the value ─────────────

  public record Member(String name, @Lookup String teamId) {}

  /** The listing is the lookup's label supplier, as a form's view is: "t-2" is drawn "Billing". */
  @UI("/conformance/lookup-column")
  @Title("Members")
  public static class MembersListing implements Listing<Member>, LookupLabelSupplier {
    @Override
    public ListingData<Member> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(new Member("Ana", "t-2"), new Member("Bo", "t-9")));
    }

    @Override
    public String label(String fieldName, Object id, HttpRequest httpRequest) {
      return "t-2".equals(id) ? "Billing" : null;
    }
  }

  // ── bar-cells ───────────────────────────────────────────────────────────────

  /** A trace's span: its offset and duration on the whole trace's time axis, toned by status. */
  public record TraceSpan(String span, Bar timeline) {}

  @UI("/conformance/bar-cells")
  @Title("Trace")
  public static class TraceListing implements Listing<TraceSpan> {
    @Override
    public ListingData<TraceSpan> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(
          List.of(
              new TraceSpan("checkout", new Bar(0, 6300, 6300, null, null)),
              new TraceSpan(
                  "charge-payment", new Bar(2593, 3717, 6300, "danger", "+2593 ms · 3.7 s")),
              new TraceSpan("progress", Bar.percent(40))));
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

  /**
   * User-switchable result views: the listing offers table, list and cards ({@code gridLayouts}),
   * the first one being the default ({@code gridLayout}).
   */
  public record Product(String name, String category, double price) {}

  @UI("/conformance/grid-layouts")
  @Title("Products")
  public static class SwitchableProductsListing implements Listing<Product> {
    @Override
    public ListingData<Product> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(
          List.of(new Product("Desk", "Furniture", 199), new Product("Lamp", "Lighting", 39)));
    }

    @Override
    public List<io.mateu.uidl.fluent.GridLayout> gridLayouts() {
      return List.of(
          io.mateu.uidl.fluent.GridLayout.table,
          io.mateu.uidl.fluent.GridLayout.list,
          io.mateu.uidl.fluent.GridLayout.cards);
    }
  }
}
