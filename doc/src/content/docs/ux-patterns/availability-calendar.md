---
title: Availability and restrictions calendar
description: What is left to sell per product and day, toned when scarce, over the rules that govern the sale — edited in place and in ranges.
---

**Status:** ✅ Composed template — a full-width page around one `MatrixGrid`

## Intent

Whoever sells capacity — apartments, rooms, seats, slots, rental units — needs one screen that says
**how much is left, per product and day**, and that holds the **rules** of the sale on the same
grid: a minimum stay, days closed to arrival, days the sale is stopped. The figures are toned so
scarcity jumps out (two or fewer left, sold out), each figure opens its day, a rule is edited where
it is read, and a range of days is stopped or reopened in one go.

![The availability calendar in Vaadin: units left per apartment type and day, toned when scarce, the minimum-stay rows below, one day selected with the selection bar's Stop sell / Open for sale](/images/docs/availability-calendar/vaadin.png)

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

One [`MatrixGrid`](/ux-patterns/matrix-grid/) in a full-width page, with two sections:

| Part of the template | How |
|---|---|
| Products × days | one `MatrixRow` per product, one `MatrixColumn` per day (weekends `tone("neutral")`, the month as the column `group`) |
| Units left, toned | `MatrixCell.tone`: `danger` sold out or stopped, `warning` scarce; a `tooltip` says it in words |
| A day's detail | `link(true)` on the cell + `cellActionId` — the action gets `_rowId`, `_columnId` |
| Closed to arrival | a ring on the cell: `MatrixCell.mark("info")`, independent of the fill |
| A rule edited in place | an `editable` row with `MatrixEditor.integer(1, 14)` + `editActionId` (`_value`) |
| Stop / reopen a range | `selection(range)` + `selectionActions`; the action reads `MatrixSelection.from(rq, id)` |
| Reading the colours | `legend` with `MatrixLegendItem.fill` / `.mark` |

```java
@UI("/availability-calendar-demo")
@Overline("Inventory")
@Title("Availability and restrictions · Harbour Apartments")
@PageWidth(PageWidthStyle.FULL_WIDTH)
public class UnitAvailability {

  @Label("")
  Callable<Component> calendar = () -> MatrixGrid.builder()
      .id("availability")
      .rowHeaderLabel("Apartment type")
      .cellActionId("openDay")
      .editActionId("setMinStay")
      .selection(MatrixSelectionMode.range)
      .selectionActions(List.of(
          new MatrixSelectionAction("stopSell", "Stop sell", "lock"),
          new MatrixSelectionAction("openSale", "Open for sale", "unlock")))
      .legend(List.of(
          MatrixLegendItem.fill("Sold out or stopped", "danger"),
          MatrixLegendItem.fill("Two units or fewer", "warning"),
          MatrixLegendItem.mark("Closed to arrival", "info")))
      .columns(List.of(
          new MatrixColumn("2027-03-01", "Mon 1", "March 2027", null),
          new MatrixColumn("2027-03-06", "Sat 6", "March 2027", "neutral")))
      .sections(List.of(
          MatrixSection.builder().id("free").title("Units left to sell").rows(List.of(
              MatrixRow.builder().id("STU").label("Studio (8)").cells(List.of(
                  MatrixCell.builder().value("3").link(true).tooltip("3 of 8 free").build(),
                  MatrixCell.builder().value("0").tone("danger").link(true).build())).build()))
              .build(),
          MatrixSection.builder().id("rules").title("Restrictions").rows(List.of(
              MatrixRow.builder().id("min:STU").label("Studio · minimum stay")
                  .editable(true).editor(MatrixEditor.integer(1, 14))
                  .cells(List.of(MatrixCell.of(1), MatrixCell.of(2))).build()))
              .build()))
      .build();

  @Action
  Object stopSell(HttpRequest httpRequest) {
    for (var cell : MatrixSelection.from(httpRequest, "availability")) {
      // stop the sale of cell.rowId() on cell.columnId()
    }
    return new State(this);
  }
}
```

The full demo (four apartment types over three weeks, the figures recomputed after every change) is
`UnitAvailability` in `demo-redwood-showcase`, route `/availability-calendar-demo`.

### In YAML

The gallery page `tpl-availability-calendar` — every backend serves it: a `MatrixGrid` with the
same `selection`, `selectionActions`, `legend`, `editor` and action ids, the actions in the
definition's `actions:`.

## Where it works

- **Vaadin** — the whole fortnight or three weeks fit at 1440 px (the grid packs its day columns),
  solid `danger` fills, the selection bar with the range actions.
- **Redwood** — the same sections, tones, rings, legend and actions in Redwood's table look.

![The same calendar in Redwood](/images/docs/availability-calendar/redwood.png)

**Known gaps** (`design/framework-design-backlog.md` §16.2): in Redwood the day columns keep a
fixed width (about ten days are visible at 1440 px, the rest scroll), `danger` is a soft fill
rather than a solid one, and the range actions are always-on buttons under the grid instead of a
bar that appears with the selection.

**Waiting for Mateu 3.4:** parameters on a range action (stop the sale *with a reason*, set a
minimum stay over the range) come with *matrix selection actions* (#1603), and several values per
cell (availability, rate and restriction as layers of one grid) with *matrix layers* (#1604). The
allocation-matrix template waits for both.

## When to use it

Use it when the unit of work is **a figure per product and day**, not a booking: selling
capacity, allotments, quotas, staffing levels. When the user moves individual bookings between
resources, use the [planning board page](/ux-patterns/planning-board-page/).

## Related

- [Matrix grid](/ux-patterns/matrix-grid/) — the component, its month × day strip and batch editing
- [Planning board page](/ux-patterns/planning-board-page/)
