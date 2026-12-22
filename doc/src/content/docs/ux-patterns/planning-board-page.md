---
title: Planning board page
description: A page whose work surface is a resources × days board — the load of the period in the header, bookings as bars you move, resize, create and read in place.
---

**Status:** ✅ Composed template — a form with `@KPI` figures around the `PlanningBoard` component

## Intent

The dispatcher's, the front office's or the rental desk's main screen: *who or what is where,
when* — and changing it in place. Resources (vans, rooms, rooms of a venue, people) go down the
side, grouped (depot, floor) and with the attributes the planner chooses by (class, state); days go
across; each booking is a bar. The header answers *how full is the period* before the user reads
a single bar. Every change happens on the board itself: drag a bar to another resource or day,
drag its edge to change its length, drag across free days to book them, click a bar to read it.

![The planning board page in Vaadin: the period's load in the header, vans by depot with their class and state, bookings as coloured bars](/images/docs/planning-board-page/vaadin.png)

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

A view model with the period's figures as `@KPI` fields and the board as an unlabelled
`Callable<Component>` field, full width. The four interactions are four action ids on the
[`PlanningBoard`](/ux-patterns/planning-board/), each an `@Action` method that changes the model
and answers `new State(this)` so the board **and the header figures** re-render; refusing a change
is answering without changing the model — the bar snaps back.

```java
@UI("/planning-board-demo")
@Overline("Fleet")
@Title("Van planning · 1–21 February 2027")
@PageWidth(PageWidthStyle.FULL_WIDTH)
public class FleetPlanning {

  @KPI @Label("Booked van-days") String booked = "46 of 126";
  @KPI @Label("Fleet load") String load = "37 %";

  @Label("")
  Callable<Component> board = () -> PlanningBoard.builder()
      .id("fleetPlanning")
      .from(LocalDate.of(2027, 2, 1)).to(LocalDate.of(2027, 2, 21))
      .attributeColumns(List.of("Class", "State"))
      .resources(List.of(
          PlanningResource.builder().id("V-01").label("Van 01 · 3.5 t").group("North depot")
              .attributes(List.of("Large", "Ready")).build()))
      .blocks(List.of(
          PlanningBlock.builder().id("B-302").resourceId("V-01")
              .start(LocalDate.of(2027, 2, 8)).end(LocalDate.of(2027, 2, 11))
              .label("Harbour Events").color("#2563eb").status("confirmed").build()))
      .selectActionId("openBooking")
      .moveActionId("moveBooking")
      .resizeActionId("moveBooking")    // same parameters: _blockId, _resourceId, _start, _end
      .rangeSelectActionId("newBooking") // _resourceId, _start, _end of the free days
      .build();

  @Action
  Object moveBooking(HttpRequest httpRequest) {
    var p = httpRequest.runActionRq().parameters();
    // look the booking up by p.get("_blockId"); refuse a clash by answering without changing it
    return List.of(new State(this), Message.success("Moved to " + p.get("_resourceId")));
  }
}
```

The full demo (six vans in two depots, eight bookings, clash detection, the figures recomputed
after every change) is `FleetPlanning` in `demo-redwood-showcase`, route `/planning-board-demo`.

### In YAML

The gallery page `tpl-planning-board` — every backend serves it: `kpis:` and `toolbar:` on the
`type: Form`, a `PlanningBoard` as its content with the same action ids pointing at the
definition's `actions:`.

## Where it works

- **Vaadin** — the board with its attribute columns, weekends tinted, bars draggable and resizable,
  the keyboard alternative (arrows move a focused bar, Shift+arrows resize, Enter applies).
- **Redwood** — Redwood's Gantt as the board, the tool row under it to move and resize without
  dragging, the booking's summary on hover and the action's message as a toast.

![The same page in Redwood after clicking a booking](/images/docs/planning-board-page/redwood.png)

**Known gaps** (`design/framework-design-backlog.md` §16.2): Redwood folds the attribute columns
into the resource's label instead of drawing them as columns, and at 1440 px the last day of a
21-day window is cut and scrolls.

## When to use it

Use it when the screen's question is **"who/what is where, when"** and the answer has to be
re-arranged where it is read. For the progress of work over time (one row per task) use the
[Gantt page](/ux-patterns/gantt/); for figures per product and day rather than bookings, the
[availability calendar](/ux-patterns/availability-calendar/).

## Related

- [Planning board](/ux-patterns/planning-board/) — the component and its action contracts
- [Availability and restrictions calendar](/ux-patterns/availability-calendar/)
