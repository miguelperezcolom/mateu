// Corpus fixtures of the wave-1 back-office cases (§2 cell rendering, §3 summary band):
// cell-icons-tones, group-span and summary-band — same semantics and class names as Java's
// BackofficeConformanceFixtures and the .NET/Python fixtures.
import { aggregate, Bar, type as typed, decimal, groupBy, iconFor, Listing, ListingData, money, summary, text, title, toneWhen, ui } from "../../src/index.js";

// ── cell-icons-tones ────────────────────────────────────────────────────────

@toneWhen("row.amount < 0", "danger")
class Shipment {
  ref = "";
  @iconFor("AIR", "vaadin:airplane", { label: "Air" })
  @iconFor("SEA", "vaadin:boat", { tone: "info" })
  mode = "";
  @toneWhen("row.amount < 0", "danger")
  @toneWhen("row.amount > 1000", "success")
  @decimal()
  amount = 0;
  static of(ref: string, mode: string, amount: number): Shipment {
    return Object.assign(new Shipment(), { ref, mode, amount });
  }
}

// Java's nested class is ShipmentsListing too, but listing-column-options already registers one
// here (the wire names a view by its class name): the underscore keeps the page title
// "Shipments listing".
@ui("/conformance/cell-icons-tones")
@title("Shipments")
class Shipments_Listing extends Listing(Shipment) {
  search(): ListingData<Shipment> {
    const rows = [Shipment.of("S-1", "AIR", 1200)];
    return new ListingData(rows, rows.length, rows.length);
  }
}

// ── group-span ──────────────────────────────────────────────────────────────

class OrderItem {
  @groupBy({ display: "span", columns: ["orderRef", "customer"] }) orderRef = "";
  customer = "";
  item = "";
  qty = 0;
  static of(orderRef: string, customer: string, item: string, qty: number): OrderItem {
    return Object.assign(new OrderItem(), { orderRef, customer, item, qty });
  }
}

@ui("/conformance/group-span")
@title("Order items")
class OrderItemsListing extends Listing(OrderItem) {
  search(): ListingData<OrderItem> {
    const rows = [OrderItem.of("A-1", "Ann", "Room", 1)];
    return new ListingData(rows, rows.length, rows.length);
  }
}

// ── summary-band ────────────────────────────────────────────────────────────

@summary({ by: "currency" })
class Payment {
  ref = "";
  currency = "";
  @money() @aggregate("sum") amount = 0;
  @aggregate("count") @text() invoice: string | null = null;
  static of(ref: string, currency: string, amount: number, invoice: string | null): Payment {
    return Object.assign(new Payment(), { ref, currency, amount, invoice });
  }
}

@ui("/conformance/summary-band")
@title("Payments")
class PaymentsListing extends Listing(Payment) {
  search(): ListingData<Payment> {
    const rows = [Payment.of("P-1", "EUR", 10.5, "F-1"), Payment.of("P-2", "USD", 4, null), Payment.of("P-3", "EUR", 2, "F-3")];
    return new ListingData(rows, rows.length, rows.length);
  }
}

// ── bar-cells ───────────────────────────────────────────────────────────────

class TraceSpan {
  span = "";
  @typed(Bar) timeline: Bar | null = null;
  static of(span: string, timeline: Bar): TraceSpan {
    return Object.assign(new TraceSpan(), { span, timeline });
  }
}

@ui("/conformance/bar-cells")
@title("Trace")
class TraceListing extends Listing(TraceSpan) {
  search(): ListingData<TraceSpan> {
    const rows = [
      TraceSpan.of("checkout", new Bar(0, 6300, 6300)),
      TraceSpan.of("charge-payment", new Bar(2593, 3717, 6300, "danger", "+2593 ms · 3.7 s")),
      TraceSpan.of("progress", Bar.percent(40)),
    ];
    return new ListingData(rows, rows.length, rows.length);
  }
}

export const backofficeCases: Record<string, Function> = {
  "bar-cells": TraceListing,
  "bar-cells-search": TraceListing,
  "cell-icons-tones": Shipments_Listing,
  "group-span": OrderItemsListing,
  "summary-band": PaymentsListing,
};
