---
title: Record page
description: One business record read as a page — status badge, key figures, one primary action and the rest in «…», and the related lists in tabs with their totals.
---

**Status:** ✅ Composed template — built from existing pieces, no dedicated archetype

## Intent

Most back-office work starts on a record: an order, a booking, a contract, a ticket. The page has
to answer three questions in this order: *what is it and in what state* (title, status badge),
*how is it going* (the key figures: total, invoiced, outstanding, the promised date), and *what can
I do with it now* (one primary action, the others one click away). Under that header, the record's
related lists — lines, shipments, invoices, history — sit in **tabs**, each with its own totals, so
the page stays one screen high however much the record has.

![The record page in Vaadin: overline, title, status badge, four key figures, actions and the Lines tab with its totals footer](/images/docs/record-page/vaadin.png)

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

A plain view model. Each part of the template is one annotation:

| Part of the template | How |
|---|---|
| Category above the title | `@Overline("Sales order")` |
| Status badge beside the title | a `@BadgeInHeader` field |
| Key figures under the title | `@KPI` fields (dates, amounts and numbers are written in the user's locale); tone one with `ToneSupplier` |
| Primary action | `@Toolbar(buttonStyle = ButtonStyle.primary)` |
| Secondary actions | more `@Toolbar` methods — Redwood keeps one primary and folds the rest into a «…» menu |
| A dangerous action | `@Toolbar(confirm = "…")` asks before it runs |
| Related lists | `@Tab` on a `List<Row>` field: a read-only table per tab |
| Totals of a list | `@Aggregate` on the row's numeric field |
| History | `@Tab` on a `Callable<Component>` returning a `Timeline` |

```java
@UI("/record-page-demo")
@Overline("Sales order")
@Title("SO-2048 · Lindqvist Interiors")
@ReadOnly
public class SalesOrderRecord implements ToneSupplier {

  public record OrderLine(
      String sku, String item, int quantity, double unitPrice,
      @Aggregate(AggregateFunction.sum) double amount) {}

  @BadgeInHeader(color = "warning")
  String status = "Partly shipped";

  @KPI @Label("Order total") Amount total = new Amount("EUR", 18_640.00);
  @KPI Amount invoiced = new Amount("EUR", 11_200.00);
  @KPI Amount outstanding = new Amount("EUR", 7_440.00);
  @KPI LocalDate promised = LocalDate.of(2027, 2, 12);

  @Tab("Lines")
  List<OrderLine> lines = List.of(
      new OrderLine("CH-210", "Oak dining chair", 24, 185.00, 4_440.00),
      new OrderLine("TB-118", "Extending table, 8 seats", 3, 1_640.00, 4_920.00));

  @Tab("History")
  Callable<Component> history = () -> Timeline.builder()
      .items(List.of(
          TimelineItem.builder().title("Order confirmed").timestamp("8 Jan 2027").build()))
      .build();

  @Toolbar(order = 1, buttonStyle = ButtonStyle.primary)
  public Message shipRemaining() {
    return Message.success("Shipment planned for the remaining lines");
  }

  @Toolbar(order = 2)
  public Message sendConfirmation() {
    return Message.success("Order confirmation sent");
  }

  @Toolbar(order = 3, confirm = "The customer and the warehouse will be told.")
  public Message cancelOrder() {
    return Message.success("Order cancelled");
  }

  @Override
  public StatusType toneOf(String name) {
    return "outstanding".equals(name) ? StatusType.WARNING : null;
  }
}
```

The full demo (four tabs: lines, shipments, invoices, history) is `SalesOrderRecord` in
`demo-redwood-showcase`, route `/record-page-demo`.

### In YAML

The same page as a definition — every backend (Java, .NET, Python, TypeScript) serves it: the
gallery page `tpl-record-page` (`conformance/matrix/specs/ui/gallery/tpl-record-page.yaml`).
`kpis:`, `badges:` and `toolbar:` on the `type: Form`, a `TabLayout` of `Listing`s as its content.

## Where it works

- **Vaadin** — header with overline, badge, figures (the toned one coloured) and actions; tabs;
  totals footer under each list with `@Aggregate`.
- **Redwood** — Redwood's record header (overline, title + badge, figures as label/value pairs,
  the primary button and the secondaries in «…»), the tabs in the content card.

**Known gaps** (tracked in `design/framework-design-backlog.md`): Redwood draws no totals footer
for a record's own list (`@Aggregate` on a `List<Row>` field) and does not tone a key figure yet;
Vaadin keeps three secondary actions inline when they fit instead of folding them into «…»;
a YAML `Listing` whose rows come from a static `data:` URL gets no totals either (the totals are
computed by the search, which a static source has not got).

![The same record page in Redwood](/images/docs/record-page/redwood.png)

## When to use it

Use it for a record the user **reads and acts on** — the actions change its state (ship, invoice,
cancel) rather than its fields. When the record is mostly **edited**, use
[advanced create and edit](/ux-patterns/advanced-create-and-edit/); when the key facts must stay
visible beside the tabs, [item overview](/ux-patterns/item-overview/); when the user jumps between
records of the same type, [general overview](/ux-patterns/general-overview/).

## Related

- [Entity header](/ux-patterns/entity-header/) — the same header composed as a component
- [Totals & row grouping](/ux-patterns/aggregates/)
- [Search → results → row actions](/ux-patterns/search-results-row-actions/) — how the user gets
  to the record
