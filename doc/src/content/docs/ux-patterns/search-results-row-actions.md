---
title: Search → results → row actions
description: Find records with a search box and typed filters folded into chips, read the results with their status, and act on one row from its own menu.
---

**Status:** ✅ Composed template — `SmartSearchPage` + row actions; a views switcher comes with
switchable result views (Mateu 3.4)

## Intent

The other half of record work: before acting on a record the user has to **find** it. The page is
a search box with typed filters — each applied filter folds into a removable **chip**, so the
query stays readable and one click undoes a part of it — over the results, each row with its
status, and on each row a menu with what can be done to **that** record now. The menu follows the
record's state: a delivered shipment can be tracked, not rescheduled or cancelled, and the menu
says why.

![Search and row actions in Vaadin: the search bar, the results with status badges and the row menu's action run](/images/docs/search-results-row-actions/vaadin.png)

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Extend [`SmartSearchPage`](/ux-patterns/smart-search/) (the filters class gives the typed facets)
and give the row a `ColumnActionGroup` field: one `ColumnAction` per entry of the row's menu,
naming the page method that runs it with the row as its argument. Build the group per row, so the
entries follow the row's state — `disabled` + `disabledReason` for what does not apply, `confirm`
for what is hard to undo, `separatorBefore` to set the dangerous entry apart.

```java
@UI("/search-results-demo")
@Title("Shipments")
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class ShipmentSearch
    extends SmartSearchPage<ShipmentSearch.ShipmentFilters, ShipmentSearch.ShipmentRow> {

  public enum State { BOOKED, IN_TRANSIT, DELAYED, DELIVERED }

  public static class ShipmentFilters {
    String customer;
    Set<State> states;
    DateRange eta;
  }

  public record ShipmentRow(
      String id, String customer, String destination,
      @Status(defaultStatus = StatusType.NONE, mappings = {
          @StatusMapping(from = "DELAYED", to = StatusType.WARNING),
          @StatusMapping(from = "DELIVERED", to = StatusType.SUCCESS)})
      State state,
      LocalDate eta,
      ColumnActionGroup actions) {}

  static ColumnActionGroup actionsFor(State state) {
    var done = state == State.DELIVERED;
    return new ColumnActionGroup(new ColumnAction[] {
        new ColumnAction("track", "Track"),
        new ColumnAction("reschedule", "Reschedule", done),
        ColumnAction.builder()
            .methodNameInCrud("cancelShipment").label("Cancel shipment")
            .disabled(done).disabledReason(done ? "Already delivered" : null)
            .confirm("Cancel shipment ${row.id}? The customer will be told.")
            .separatorBefore(true)
            .build()});
  }

  @Override
  public ListingData<ShipmentRow> search(SearchRequest request, HttpRequest httpRequest) {
    var filters = filters(request);
    return ListingData.from(List.of(/* the rows matching request.searchText() and filters */));
  }

  public Message track(ShipmentRow row) {
    return Message.success(row.id() + " arrives " + row.eta());
  }

  public Message reschedule(ShipmentRow row) {
    return Message.success(row.id() + " moved to the next delivery slot");
  }

  public Message cancelShipment(ShipmentRow row) {
    return Message.success(row.id() + " cancelled");
  }
}
```

The full demo is `ShipmentSearch` in `demo-redwood-showcase`, route `/search-results-demo`. The
`@Trigger(OnLoad)` preloads the results; leave it out for a page that starts empty and waits for
the query.

### In YAML

The gallery page `tpl-search-results` — every backend serves it: a `Listing` with
`searchable: true`, `filters:` (the typed facets) and a column `dataType: actionGroup` whose row
value is `{actions: [{methodNameInCrud, label, disabled, disabledReason, separatorBefore}]}`; each
`methodNameInCrud` names an action of the definition's `actions:`.

## Where it works

- **Vaadin** — smart search bar with chips, status badges, the row's ⋮ menu, the action's message
  as a toast.
- **Redwood** — Redwood's search field over the collection, the row's «More actions» menu, the
  action's message as a toast.

![The same page in Redwood after running Track from a row's menu](/images/docs/search-results-row-actions/redwood.png)

**Waiting for Mateu 3.4:** a **views switcher** over the same results (table / cards / map —
*switchable result views*) and a **row action panel** that keeps the selected row's actions and
summary beside the results instead of in a menu. This page will show both when they ship.

**Known gap:** a `SmartSearchPage`'s results are not selectable, so an action over the selection
(`@ListToolbarButton`) stays disabled — use an [`AutoCrud`](/ux-patterns/bulk-actions/) listing
when the page needs bulk actions.

## When to use it

Use it when the user arrives with **something to find** — a reference, a customer, a state — and
leaves having acted on one record. When most work is on a fixed set of pending items, prefer the
[to-do list](/ux-patterns/to-do-list/); when the user walks the results one by one, prefer
[collection detail](/ux-patterns/collection-detail/).

## Related

- [Smart search](/ux-patterns/smart-search/) — the archetype this page extends
- [Record page](/ux-patterns/record-page/) — where a row usually leads
- [Bulk actions](/ux-patterns/bulk-actions/)
