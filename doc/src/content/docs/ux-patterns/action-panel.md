---
title: Action panel ("I want to…")
description: A categorised action overlay — the record's actions in columns by category, populated ones first, "Show more", "Hide unpopulated" and a keyboard shortcut.
---

**Status:** ✅ Implemented

![A reservation page with its "I want to…" trigger above the header card](/images/docs/action-panel/reservation-detail.png)

## Intent

Back-office records accumulate dozens of actions — modify the routing, add a trace, copy the reservation, open the folio history, go to billing. A toolbar cannot hold them and a flat menu hides how they relate. The pattern used by hospitality and ERP suites (OPERA Cloud's **"I Want To…"**) is a layer over the page with the actions grouped **by category** in columns, the ones with data behind them listed first and emphasised, and a keyboard shortcut to open it.

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Return an `ActionPanel` anywhere in the page's components. Each `ActionPanelCategory` is a column; each `ActionPanelItem` dispatches its `actionId` (with its `parameters`) through the standard action mechanism, exactly like a button — so an `@Action` method with that name runs.

```java
ActionPanel.builder()
        .shortcut("ctrl+i")
        .hideUnpopulatedToggle(true)
        .categories(List.of(
                new ActionPanelCategory("Modify", List.of(
                        ActionPanelItem.builder().label("Traces").actionId("traces").count(2).build(),
                        new ActionPanelItem("Routing", "routing"))),
                new ActionPanelCategory("Go to", List.of(
                        ActionPanelItem.builder().label("Billing").actionId("goTo")
                                .parameters(Map.of("target", "billing")).build()))))
        .build()
```

**State-dependent actions** need nothing special: the server builds the panel, so it includes (or disables) what applies to the record's current state — `Check in` for an arriving reservation, `Check out` for one in house.

### Options

| Parameter | Effect |
|---|---|
| `label` | the trigger's text — defaults to `I want to…` |
| `shortcut` | opens the panel from the keyboard (`ctrl+i`; matched by key or physical key, so it is keyboard-layout independent) |
| `maxPerCategory` | actions shown per column before **Show more** (default 10) |
| `hideUnpopulatedToggle` | adds a **Hide unpopulated** switch that hides the actions without data, and the columns it leaves empty |
| item `populated` | the action has data behind it: listed first and in bold |
| item `count` | shown next to the label (`Traces (2)`, `25+` above 25); a count above zero implies `populated` |
| item `disabled` | shown but not actionable |

Opening, **Show more** and **Hide unpopulated** are client-side state: no server round trip. Picking an action closes the layer.

## From a listing row (since 3.4)

From a search result, one click should open everything you can do with that record — with a count
of what is already there ("Notes 3", "Payments 12"). Building that panel for every row of the page
would cost a handful of queries per row, so the row asks for it **when it is opened**:

- A row action (`ColumnAction`) names a method that **returns an `ActionPanel`**. The method runs
  only on click, for that row, and the panel opens at once over the listing — no trigger button
  (`overlay: true` on the wire: an `Add` fragment, like a returned `Dialog`).
- Each action of the panel runs as a **row action of the same row**: the server rewrites its id to
  `action-on-row-<actionId>` and adds the row as `_clickedRow`, so the method receives the row like
  any row action, and may navigate, open a `Dialog` or a `Drawer`, or answer a `Message`. The
  item's own `parameters` travel too.
- **Keyboard:** the row's action button opens it (Enter/Space); focus moves into the layer and
  stays there, **Escape** closes it, and closing it puts the focus back on the row's button.

```java
// a row (record OrderRow(String id, String customer, ColumnActionGroup actions)) offers
// the panel, plus a plain action with its count
OrderRow toRow(Order order) {
    return new OrderRow(order.id(), order.customer(), new ColumnActionGroup(new ColumnAction[] {
            new ColumnAction("actionsFor", "Actions…"),
            new ColumnAction("notes", "Notes").withCount(order.notes())}));
}

// in the listing: built when the user opens it
public ActionPanel actionsFor(OrderRow row) {
    return ActionPanel.builder()
            .label("Order " + row.id())
            .hideUnpopulatedToggle(true)
            .categories(List.of(
                    new ActionPanelCategory("View", List.of(
                            ActionPanelItem.builder().label("Payments").actionId("payments")
                                    .count(payments.countFor(row.id())).build())),
                    new ActionPanelCategory("Go to", List.of(
                            new ActionPanelItem("Customer", "customer")))))
            .build();
}

public Message payments(OrderRow row) {
    return new Message("Payments of " + row.id());
}
```

Any other action may return an `ActionPanel` too (a toolbar button, a page action): it opens the
same way, its items dispatched as they are. In .NET (`return new ActionPanel { … }` from an
`[Action]`/`[Button]` method), Python (`return fluent.ActionPanel(...)`) and TypeScript
(`return new ActionPanel({ … })`) it works for those; per-row actions in row data (`ColumnAction`)
exist in the Java backend only, so the row binding is Java's (the ports bind items the same way
when a request carries `action-on-row-…` and `_clickedRow`).

### Counts on a plain row menu

`ColumnAction` carries `count` and `populated` too (`new ColumnAction("notes", "Notes").withCount(3)`):
the row's button or ⋮ menu shows "Notes (3)" (capped at "25+") and emphasises populated entries. Each
count is computed for every row of the page, so keep them for cheap ones and leave the rest to the
panel.

## Where it works

- **Vaadin** — the shared `mateu-action-panel` element (modal layer with focus trap, Esc closes); an overlay panel opens without its trigger and gives the focus back to the row's button.
- **Redwood (Oracle VB)** — JET's `oj-dialog` with `oj-button`s and an `oj-switch` for Hide unpopulated; an overlay panel is drawn in the page's modal.
- **Primer, SLDS, UI5 (React)** — the kit's `Dialog`; an overlay panel is a layer of the session's overlay stack.
- **React Native** and the **IntelliJ plugin** — native modal / dialog with the same ordering and cut (the IntelliJ plugin draws a page's panel; a row's overlay panel is not drawn there yet).
- Also available from the C# (`new ActionPanel { Categories = … }`) and Python (`fluent.ActionPanel(categories=…)`) backends.

## Related

- [Keyboard shortcuts](/ux-patterns/keyboard-shortcuts/)
- [Bulk actions](/ux-patterns/bulk-actions/) — actions over the selected rows of a listing

**See it live in the Explorer:** [Action panel ("I want to…")](https://explorer.mateu.io/behaviour/actions/action-panel-dispatch) · [ActionPanel ("I want to…")](https://explorer.mateu.io/components/actions-and-navigation/action-panel)
