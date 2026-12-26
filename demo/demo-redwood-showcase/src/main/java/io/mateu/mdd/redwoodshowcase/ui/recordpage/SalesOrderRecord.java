package io.mateu.mdd.redwoodshowcase.ui.recordpage;

import io.mateu.uidl.annotations.Aggregate;
import io.mateu.uidl.annotations.BadgeInHeader;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Amount;
import io.mateu.uidl.data.AggregateFunction;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.data.Timeline;
import io.mateu.uidl.data.TimelineItem;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ToneSupplier;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.Callable;

/**
 * The «Record page» template: one business record (a sales order) read as a page — a header with
 * the record's status badge, its key figures (@KPI, one of them toned), one primary action and the
 * secondary ones (which collapse into the «…» menu), and the record's related lists in TABS, each
 * with its totals footer (@Aggregate). Documented in doc/…/ux-patterns/record-page.md; the same
 * screen in YAML is the gallery page tpl-record-page.
 */
@UI("/record-page-demo")
@Overline("Sales order")
@Title("SO-2048 · Lindqvist Interiors")
@ReadOnly
public class SalesOrderRecord implements ToneSupplier {

  public record OrderLine(
      String sku,
      String item,
      int quantity,
      double unitPrice,
      @Aggregate(AggregateFunction.sum) double amount) {}

  public record Shipment(
      String reference, String carrier, LocalDate shipped, String status, int parcels) {}

  public record Invoice(
      String number,
      LocalDate issued,
      LocalDate due,
      String status,
      @Aggregate(AggregateFunction.sum) double amount) {}

  @BadgeInHeader(color = "warning")
  String status = "Partly shipped";

  @KPI
  @Label("Order total")
  Amount total = new Amount("EUR", 18_640.00);

  @KPI Amount invoiced = new Amount("EUR", 11_200.00);

  @KPI Amount outstanding = new Amount("EUR", 7_440.00);

  @KPI LocalDate promised = LocalDate.of(2027, 2, 12);

  @Tab("Lines")
  List<OrderLine> lines =
      List.of(
          new OrderLine("CH-210", "Oak dining chair", 24, 185.00, 4_440.00),
          new OrderLine("TB-118", "Extending table, 8 seats", 3, 1_640.00, 4_920.00),
          new OrderLine("SF-402", "Three-seat sofa, linen", 4, 1_320.00, 5_280.00),
          new OrderLine("LM-077", "Floor lamp, brass", 10, 260.00, 2_600.00),
          new OrderLine("RG-930", "Wool rug, 200 × 300", 4, 350.00, 1_400.00));

  @Tab("Shipments")
  List<Shipment> shipments =
      List.of(
          new Shipment("SH-5531", "Own fleet", LocalDate.of(2027, 1, 18), "Delivered", 31),
          new Shipment("SH-5602", "Own fleet", LocalDate.of(2027, 1, 29), "In transit", 12));

  @Tab("Invoices")
  List<Invoice> invoices =
      List.of(
          new Invoice(
              "INV-7710",
              LocalDate.of(2027, 1, 18),
              LocalDate.of(2027, 2, 17),
              "Paid",
              6_800.00),
          new Invoice(
              "INV-7795",
              LocalDate.of(2027, 1, 29),
              LocalDate.of(2027, 2, 28),
              "Open",
              4_400.00));

  @Tab("History")
  Callable<Component> history =
      () ->
          Timeline.builder()
              .items(
                  List.of(
                      TimelineItem.builder()
                          .title("Second shipment left the warehouse")
                          .description("SH-5602 · 12 parcels")
                          .timestamp("29 Jan 2027")
                          .build(),
                      TimelineItem.builder()
                          .title("Invoice INV-7710 paid")
                          .description("Bank transfer")
                          .timestamp("24 Jan 2027")
                          .build(),
                      TimelineItem.builder()
                          .title("First shipment delivered")
                          .description("SH-5531 · signed by the customer")
                          .timestamp("19 Jan 2027")
                          .build(),
                      TimelineItem.builder()
                          .title("Order confirmed")
                          .description("Sent to the customer by email")
                          .timestamp("8 Jan 2027")
                          .build()))
              .build();

  @Toolbar(order = 1, buttonStyle = ButtonStyle.primary)
  public Message shipRemaining() {
    return Message.success("Shipment SH-5640 planned for the remaining lines");
  }

  @Toolbar(order = 2)
  public Message sendConfirmation() {
    return Message.success("Order confirmation sent");
  }

  @Toolbar(order = 3)
  public Message duplicate() {
    return Message.success("Draft SO-2051 created from this order");
  }

  @Toolbar(order = 4, confirm = "The customer and the warehouse will be told.")
  public Message cancelOrder() {
    return Message.success("Order cancelled");
  }

  @Override
  public StatusType toneOf(String name) {
    return "outstanding".equals(name) ? StatusType.WARNING : null;
  }
}
