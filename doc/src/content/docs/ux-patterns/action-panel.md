---
title: Action panel ("I want to…")
description: A categorised action overlay — the record's actions in columns by category, populated ones first, "Show more", "Hide unpopulated" and a keyboard shortcut — or the same panel drawn inline as a record page's link cloud.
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

## Inline: a link cloud on a record page

A record page — an order, a customer, a booking — often wants its related records **in its body**,
not behind a button: "Notes 3 · Payments 12 · Documents · Changes 5 …". `inline(true)` draws the same
panel that way: one block per category (its title as a heading, its items as a list of links) in up
to `columns` columns, populated links first and in bold with their count, empty ones dimmed.

```java
@UI("/orders/1042")
@Title("Order 1042")
public class OrderPage {

  String customer = "Northwind Traders";

  @Label("")
  Callable<Component> related = () -> ActionPanel.builder()
          .inline(true)
          .columns(3)
          .hideUnpopulatedToggle(true)
          .categories(List.of(
                  new ActionPanelCategory("Activity", List.of(
                          ActionPanelItem.builder().label("Notes").actionId("notes").count(3).build(),
                          new ActionPanelItem("Changes", "changes"))),
                  new ActionPanelCategory("Billing", List.of(
                          ActionPanelItem.builder().label("Payments").actionId("payments").count(12).build(),
                          new ActionPanelItem("Refunds", "refunds")))))
          .build();

  @Action
  Drawer notes() {
    return Drawer.builder().headerTitle("Notes").content(new Text("3 notes")).build();
  }
}
```

A link dispatches its `actionId` exactly like an item of the overlay panel, so its action can answer
with a `Dialog` or a `Drawer` to open the related records over the page, run something, or navigate.

| Parameter | Effect inline |
|---|---|
| `inline` | draws the panel in the page (a link cloud) instead of behind a trigger |
| `columns` | the most columns the cloud uses (default 3); fewer when the page is narrow, down to one |
| `label` | an optional heading (no default: without it there is none) |
| `hideUnpopulatedToggle` | a **Hide empty** toggle: hides the empty links and the blocks they leave empty |
| `maxPerCategory` | links shown per block before **Show more** (default 10) |
| `shortcut` | ignored: there is nothing to open |

**Accessibility.** The cloud is a navigation landmark (`<nav>`, named by the heading or "Related"),
each category a section labelled by its heading, its links a list. The count is part of the link's
name ("Notes (3)"); a disabled item is not a link. The toggle is a pressed button (`aria-pressed`) on
Vaadin, a switch on Redwood, Primer, SLDS, UI5 and React Native.

In the other backends: .NET `new ActionPanel { Inline = true, Columns = 3, Categories = … }`, Python
`fluent.ActionPanel(inline=True, columns=3, categories=…)`, TypeScript
`new ActionPanel({ inline: true, columns: 3, categories: [...] })`.

## Where it works

- **Vaadin** — the shared `mateu-action-panel` element (modal layer with focus trap, Esc closes).
- **Redwood (Oracle VB)** — JET's `oj-dialog` with `oj-button`s and an `oj-switch` for Hide unpopulated.
- **React Native** and the **IntelliJ plugin** — native modal / dialog with the same ordering and cut.
- Also available from the C# (`new ActionPanel { Categories = … }`) and Python (`fluent.ActionPanel(categories=…)`) backends.
- **Inline (link cloud):** Vaadin and Aura (`mateu-link-cloud`), Redwood (a `<nav>` of borderless `oj-button`s and an `oj-switch`), Primer, SLDS and UI5 (the kit's links and toggle switch) and React Native; from Java, C#, Python and TypeScript (where `ActionPanel` is new — it serves both the overlay and the inline panel).

## Related

- [Keyboard shortcuts](/ux-patterns/keyboard-shortcuts/)
- [Bulk actions](/ux-patterns/bulk-actions/) — actions over the selected rows of a listing

**See it live in the Explorer:** [Action panel ("I want to…")](https://explorer.mateu.io/behaviour/actions/action-panel-dispatch) · [ActionPanel ("I want to…")](https://explorer.mateu.io/components/actions-and-navigation/action-panel)
