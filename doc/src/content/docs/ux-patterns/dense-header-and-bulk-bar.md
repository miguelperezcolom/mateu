---
title: Dense header & bulk bar
description: A record page with a compact read-only header of property cells over a grid of child rows whose actions appear in a bar when rows are selected.
---

**Status:** 🧪 Experimental (since 3.0.23) — `@Section(dense)`, `@Button(forGrid)` and
`Listing.bulkBar()` may still change.

## Intent

A back-office **detail page**: an order, a booking, an invoice. The top of the page says what the
record is (number, customer, status, currency, warehouse…) in as little height as possible, and
below it the record's **child rows** (the order lines) are worked on in batches: select two lines,
confirm them; select one, split it.

Two pieces make it:

- a **dense header** — read-only *property cells*, the label above the value, four per row;
- a **bulk bar** bound to the grid — hidden until rows are selected, then
  "2 selected · Confirm lines · Cancel lines · More ▾ · Clear selection".

## Solution

:::note[Imports]
The samples leave out their `import` lines. `@Button` (the annotation) and `Button` (the record)
share a simple name — see [Java imports](/reference/java-imports/).
:::

```java
@Title("Order A-1001")
public class OrderRecord {

  @Section(value = "Order", dense = true)
  public String number = "A-1001";
  public String customer = "Northwind Traders";
  public String status = "Open";
  public String currency = "EUR";
  public String warehouse = "Madrid";
  public String salesRep = "Ana García";

  @Section("Lines")
  @ReadOnly
  public List<OrderLine> lines = new ArrayList<>();   // the order's lines

  @Toolbar
  public Message print() { … }            // stays in the page toolbar

  @Button(forGrid = "lines", selection = ActionSelection.MANY)
  public Message confirmLines(List<OrderLine> picked) {
    return new Message("Confirmed " + picked.size() + " lines");
  }

  @Button(forGrid = "lines", selection = ActionSelection.MANY,
          confirm = "Cancel ${selectionCount} lines?")
  public Message cancelLines(List<OrderLine> picked) { … }

  @Button(forGrid = "lines", group = "More", selection = ActionSelection.ONE)
  public Message splitLine(List<OrderLine> picked) { … }
}
```

### The dense header

`@Section(dense = true)` turns every data field of the section into a read-only **property cell**:
the label small and muted above the value, plain text, no input chrome. The cells flow four per row
(`@Section(columns = N)` sets another count) and fewer on a narrow screen. Grid and component
fields of the section are left as they are. Compared with `propertyList = true` (one column of
label-left / value-right rows) it fits twice the facts in the same height.

### The bulk bar

`@Button(forGrid = "lines")` moves a button out of the page's button row into the **bulk bar of the
`lines` grid**:

- the grid offers multi-row selection, even when it is read-only;
- the bar is drawn above the grid only while rows are selected, with the count and a
  **Clear selection** button;
- `group`, `section`, `selection`, `enabledWhen`, `disabledReason` and `confirm` work as on any
  [hierarchical action](/reference/key-annotations/): `selectionCount` is the count of **this
  grid's** selection, so `selection = ONE` disables *Split line* with "Select one row" while two
  lines are selected — and the server refuses it with the same reason if the request comes anyway;
- a `List<Row>` parameter receives the selected rows of the grid; on a grid inside an `@Inline`
  sub-form or a tab, the grid's own selection is the one read;
- a bulk action does **not** validate the record (it acts on child rows, it is not a submit) unless
  its `@Action(validationRequired = true)` says so.

### The same bar on a listing

A listing that overrides `bulkBar()` draws its toolbar actions that need a selection
(`selection = ONE | MANY`, or `rowsSelectedRequired`) in the same bar instead of waiting, disabled,
in the toolbar:

```java
public class OrderLines implements Listing<OrderLine> {
  @Override public ListingData<OrderLine> search(SearchRequest rq, HttpRequest http) { … }

  @Override public boolean bulkBar() { return true; }

  @ListToolbarButton(selection = ActionSelection.MANY)
  public Message archive(List<OrderLine> selection) { … }
}
```

## Wire

- `FormFieldDto.propertyCell` — the field is a property cell.
- `FormFieldDto.bulkActions` — the grid field's bulk bar (ordinary `ButtonDto`s, groups as children).
- `CrudlDto.bulkBar` — the listing draws its selection actions in a bulk bar.

All three are absent when off. Conformance cases: `dense-header-bulk-bar` (+ `-action`, `-refused`)
and `bulk-bar-listing`.

## Renderers

| Renderer | Dense header | Bulk bar |
| --- | --- | --- |
| Vaadin / Aura | property cells in the form layout | a toolbar above the grid |
| Redwood | Spectra's stacked read-only rows | `oj-table` multiple selection + an `oj-toolbar` that appears (Redwood "table with selection") |
| Primer / UI5 / SLDS | property cells | Primer selection bar / UI5 table header toolbar / SLDS list header |
| React Native | two columns on a phone | a bottom action bar in selection mode |
| IntelliJ | property cells | a toolbar above the table |

## Other servers

Same wire from .NET, Python and TypeScript:

| | Dense section | Bulk-bar button | Listing bulk bar |
| --- | --- | --- | --- |
| .NET | `[Section("Order", Dense = true)]` | `[Button(ForGrid = "lines", Group = "More", Selection = Selection.One)]` | `[BulkBar]` on the listing class |
| Python | `Section("Order", dense=True)` | `@button(for_grid="lines", group="More", selection="one")` | `def bulk_bar(self) -> bool: return True` |
| TypeScript | `@section("Order", { dense: true })` | `@button(undefined, { forGrid: "lines", group: "More", selection: "one" })` | `bulkBar(): boolean { return true; }` |

The list parameter receives the grid's selection (`selectedRows` of the request in TypeScript), and
the server re-checks the selection rule against that grid in every port.

## Principles served

- **Density where it pays** — the facts of the record in two rows, not eight.
- **Workflow over screens** — child rows are acted on where they are shown.
- **Explain, don't hide** — an action that cannot run says why.

## Related

- [Bulk actions](/ux-patterns/bulk-actions/) — the listing toolbar actions on a selection
- [Item overview](/ux-patterns/item-overview/) — a record page with a key-info panel
