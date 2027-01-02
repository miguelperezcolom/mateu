---
title: Listing layout
description: The layouts a listing can render in — table by default, and how to ask for a different one.
---

Every listing in Mateu renders in one of five layouts. **A listing you do not configure is a table** — at any screen width. Ask for a different layout with `gridLayout()` when a table is not the right shape for your data, or let the user switch between several with `gridLayouts()`.

![Listing with search bar, filters and paginated table](/images/docs/build/listing.png)

---

## The four layouts

| Layout | How you get it | Best for |
|---|---|---|
| **table** | the default | Dense data with many comparable fields |
| **list** | `gridLayout(GridLayout.list)` | Navigation-heavy UIs: a title line plus secondary info |
| **cards** | `gridLayout(GridLayout.cards)` | Product catalogues, media galleries |
| **masterDetail** | `gridLayout(GridLayout.masterDetail)` | Complex entities that need side-by-side browsing |
| **tree** | `gridLayout(GridLayout.tree)` | Hierarchical rows — see [Tree layout](#tree-layout-hierarchical-rows) |

### Let the user switch layouts (`gridLayouts()`)

Some listings read well in more than one shape — a product list a buyer scans as cards and a
stock clerk compares as a table. Declare the layouts the **user** may choose from with
`gridLayouts()`; the renderer draws a compact view switcher in the listing's toolbar:

```java
@Title("Products")
public class Products implements Listing<Product> {

  @Override
  public ListingData<Product> search(SearchRequest request, HttpRequest httpRequest) { ... }

  @Override
  public List<GridLayout> gridLayouts() {
    return List.of(GridLayout.table, GridLayout.list, GridLayout.cards);
  }
}
```

- **The default** is `gridLayout()` when you declare it, else the first layout listed. A declared
  `gridLayout()` the list leaves out is offered first.
- **Only `table`, `list`, `cards` and `masterDetail` are choices.** `tree` is a shape of the data,
  not a way of looking at it, so a tree listing offers no switcher; fewer than two choices = no
  switcher.
- **Switching re-draws the rows already fetched** — no request to the server.
- **The choice is remembered per listing** for that browser (route + listing id, the same entry in
  every web renderer), and it **travels with a saved view**: saving a view keeps the result view
  chosen, applying one gives it back (a view saved without one opens in the default).
- The switcher is a labelled group ("View as") of icon buttons, each with its layout's name as its
  accessible name and `aria-pressed` on the active one (Redwood: an `oj-buttonset-one`).
- A `Crud` / `AutoCrud` orchestrator answers the same `gridLayouts()`; a fluent `Listing` takes
  `.gridLayouts(List.of(...))`, and a YAML listing `gridLayouts: [table, list, cards]`.
- **Ports:** .NET `GridLayouts()` (override on the listing, `GridLayouts` on the fluent/YAML
  listing), Python `grid_layouts()`, TypeScript `gridLayouts()` / the `gridLayouts` listing option.
- **Renderers:** Vaadin and Aura, Redwood, Primer, Fiori (UI5) and SLDS offer every choice. In
  Redwood, `list` draws the rows as list items and `masterDetail` opens the clicked row's fields in
  a side panel only when the row has no other destination (no `rowRoute`, not navigable). The
  phone app (React Native) offers them too — `masterDetail` there is a list whose tapped row opens
  its detail under it — and keeps the choice per app on the device.

### Why the default is not inferred

It used to be. The framework measured the total column weight against the available width and
picked table, list, cards or master-detail from the result. The measurement was reasonable and the
outcome was not: the same screen looked like a different screen on a narrower window, on a second
monitor, or the day somebody added a column — and nothing in the model said it would. A listing is
a table until it says otherwise; if you want cards, say `cards`.

**On a phone, a listing that says no layout is drawn as cards** (a `Crud` and a plain `Listing` alike), so no
column is pushed off the screen (since 3.13; Redwood draws list items). The cards go down the page with it, keep the
row buttons and the selection boxes, and have a **Sort by** list where the table had its headers. A tap opens a card
where a click on the row opens it. Listings that need their columns keep the table and scroll it sideways inside
the listing box: inline editing, totals, groups, a detail under the row. So does `gridLayout = table`, and a
`tree` stays a tree. A listing in a narrow part of a wide window keeps the table.

**What a card shows** (web and Redwood renderers alike): the first `image` column as its picture,
the identifier column (or the first one) as its title, `Status` columns as badges, the `@Line(2)`
and later columns as secondary lines, the remaining columns (up to six) as label/value pairs, and
the row actions as buttons (in the Redwood renderer two or more are one "⋮" menu). Clicking a card does what clicking a table row does. In the Redwood
renderer `list` renders as list items (the phone's list items, at every width), `tree` as a table whose rows fold (see
[Tree layout](#tree-layout-hierarchical-rows)) and `cards` as cards; `masterDetail`
renders the table, and a click on a row (when it has no `rowRoute` and is not navigable) opens its
fields in a panel beside it — a full-screen sheet on a phone.

**A `list` without labels**: under its title, each row of the `list` layout says `Label: value` for the other
columns. Where the value speaks for itself (a mail's subject and time), give the row field an empty label and
only the value is written. The table's header is empty for that column too, so do it on listings that are
always a list.

```java
public record Mail(
    String id, @Priority(value = 1, identifier = true) String from,
    @Label("") String subject, @Label("") String when) {}
```

**Rows on several lines (`@Line`)**: a listing with more columns than fit side by side can put some
of them on a second (third…) line of each row — `@Line(2)` on the row field. Line 1 keeps the
ordinary columns (header labels, sorting, widths); the other lines are drawn under it as
`Label: value` pairs. Every renderer (Vaadin and Aura, Redwood, Primer, Fiori, SLDS, the phone and
the desktop app) draws them the same way, so a record still reads as ONE row:

- the lines of a row are one block — no rule between them; the rule is between rows, and hover and
  selection tint the whole block;
- lines 2 and later are a muted, smaller sub-line that starts under the first data column;
- a pair whose value is empty (null, blank, an empty list) is left out, and so is a line with no
  pair left — no `IATA:` with nothing after it;
- a long value is cut with an ellipsis; its whole `Label: value` is the pair's tooltip.

```java
public record Row(
    String locator, String hotel, String holder, LocalDate arrival,
    @Line(2) String agency, @Line(2) String iata, @Line(2) String voucher,
    @Line(2) String board, @Line(2) String remarks) {}
```

---

## Column weights

Weights no longer choose the layout, but they still describe how much room a column needs, and the
compact layouts (`list`, `masterDetail`) use the related `@Priority` metadata to decide what goes
in the summary line. 1 unit ≈ 76 px.

### Default weights by type

| Column type / stereotype | Weight (units) |
|---|---|
| `bool`, `icon` | 1.0 |
| `status`, `integer` | 1.5 |
| `combobox`, `select`, `number`, `date`, `money` | 2.0 |
| `link`, `dateTime`, `dateRange` | 2.5 |
| plain `String` | 3.0 |
| `image` | 4.0 |
| `html`, `richText`, `markdown`, `textarea` | 5.0 |

The weight is estimated **server-side from the row field's real Java type** (a `long` counter
weighs 1.5, a `LocalDate` 2.0, …) and travels with each column on the wire, so the selection is
accurate even though the coarse column `dataType` collapses most types to `string` for rendering
purposes. `@Weight` / `@ColumnWidth` still override it.

**Compact columns** are columns marked as the identifier (`@Priority(identifier = true)`) or with a priority value ≤ 2 (`@Priority(1)`, `@Priority(2)`). They are the fields shown in the condensed views (list row title, master-detail panel header).

### Column widths in the table

You can list the columns without giving them widths. Every web renderer (Vaadin, Aura, Redwood,
Primer, Fiori, SLDS) then sizes them the same way:

- **Columns with short values fit their content and do not grow.** These are identifiers, numbers,
  amounts (`money`), dates and times, booleans, statuses, enums (columns with value labels), row
  actions and buttons.
- **Text columns start from what their header needs** (at least 6rem, or 8rem when they are links) and share the remaining
  width. In the Vaadin renderer, the columns whose values would be cut get more of it, and short
  values leave it to them. Give them weights to decide it yourself: `weight: 2` (or `@Weight(2)`)
  gets twice as much as a column with weight 1. A very long value does not take the room of the
  others: it is cut with an ellipsis, and the full text shows on hover — so one long name never
  pushes the last columns off the card.
- The table fills the available width. When even the starting widths don't fit, it scrolls
  horizontally instead of squeezing them, and the edge with more columns fades.
- A numeric column's header ends where its values end.
- If no column grows, the compact ones share the width between them.

A declared `width` (`@ColumnWidth`) or `flexGrow` replaces this rule for that column, as before.
`flexGrow: "0"` makes a text column fit its content. `flexGrow: "2"` makes a compact column grow,
with weight 2.

### Frozen columns (`@Frozen`)

On a wide table, what tells the user whose row it is — the customer of an order, the room of a
booking — scrolls away with the rest. Mark that field `@Frozen` and its column stays in view while
the table scrolls sideways; `@Frozen(FrozenEdge.END)` keeps a column at the end edge instead (a
total, a status). Since 3.4.

```java
public record Order(
    String number,
    @Frozen String customer,              // stays at the start edge
    LocalDate ordered,
    String city,
    String carrier,
    String status,
    @Frozen(FrozenEdge.END) double total) {} // stays at the end edge
```

**Frozen columns are moved to their edge.** Every grid freezes from its edges, so a frozen column
left in the middle of the row would slide over its neighbours. Mateu builds the columns as: the
start-frozen ones first, then the others, then the end-frozen ones — each group in declaration
order — and a row's trailing action columns (already frozen to the end) stay last. Above, the table
reads *Customer, Number, Ordered, City, Carrier, Status, Total*. In a listing whose rows open by
click, the first start-frozen column is the row's link.

On the wire it is `GridColumn.frozen` / `frozenToEnd` (a hand-built `GridColumn` sets them
directly). The other backends spell it: .NET `[Frozen]` / `[Frozen(FrozenEdge.End)]`, Python
`Annotated[str, Frozen()]` / `Frozen(FrozenEdge.END)`, TypeScript `@frozen()` / `@frozen("end")`.

| Renderer | What a frozen column does |
|---|---|
| Vaadin, Aura | `vaadin-grid` `frozen` / `frozen-to-end`; the selection and detail columns before a start-frozen column freeze with it |
| Redwood | `oj-table` `frozenEdge` `start` / `end` |
| Primer, SLDS | sticky cells (`position: sticky`) for the leading run of frozen columns and the trailing run of end-frozen ones; the selection box sticks with the start run and the row-actions column with the end run |
| Fiori (UI5) | the responsive table never scrolls sideways — what does not fit pops in under the row — so a frozen column gets a higher importance: it is the last to leave the row |
| React Native | not applicable: the phone's listing is a list of items, and the wide-screen table scrolls as a whole |

A field on a line greater than 1 (`@Line`) is not a column and ignores `@Frozen`; so do the cards,
list and master-detail layouts, which have no horizontal scroll. A column the user moves away from
its edge with the column chooser simply scrolls.

---

## Telling the compact layouts what matters

### Mark the primary column

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
public record ProductRow(

    @Priority(value = 1, identifier = true)
    String name,

    String category,
    BigDecimal price,
    ProductStatus status
) {}
```

`identifier = true` pins this column as the row title in list and master-detail layouts. Columns with `priority ≤ 2` are included in the compact summary line.

### Override column weight

```java
public record ProductRow(

    @Weight(5.0)         // treat as very wide
    String description,

    @ColumnWidth("60px") // narrow fixed column — weight derived from px
    boolean active

) {}
```

`@Weight` takes precedence over the type-based default. `@ColumnWidth` also feeds into the weight calculation when `@Weight` is absent.

---

## Forcing a specific layout

### Via the fluent Listing builder

```java
return Listing.builder()
    .gridLayout(GridLayout.cards)
    // ...
    .build();
```

Available values: `auto` (default), `table`, `list`, `cards`, `masterDetail`, `tree`.

### Via listingType (shorthand for cards)

```java
return Listing.builder()
    .listingType(ListingType.card)
    // ...
    .build();
```

`listingType(ListingType.card)` is equivalent to `gridLayout(GridLayout.cards)`. It exists as a semantic alias for CRUDs whose primary presentation is cards.

---

## Tree layout (hierarchical rows)

`GridLayout.tree` renders the listing as an **expandable tree grid** instead of a flat table. You opt in explicitly, as with every non-default layout, and here it also changes the data contract: the rows must be hierarchical.

Two requirements:

1. **The row type exposes a self-referential `children` collection.** A row with a non-empty `children` list gets an expand/collapse toggle; leaves leave it empty or `null`.
2. **`gridLayout()` returns `GridLayout.tree`.**

```java
public record CategoryRow(

    @Priority(value = 1, identifier = true)   // becomes the expandable tree column
    String name,

    int products,

    List<CategoryRow> children                // sub-categories → the tree branches
) {}
```

```java
@UI("/catalog")
@Title("Catalog")
public class CatalogTree implements Listing<CategoryRow>, Searchable {

    @Override
    public GridLayout gridLayout() {
        return GridLayout.tree;
    }

    @Override
    public ListingData<CategoryRow> search(SearchRequest request, HttpRequest httpRequest) {
        return ListingData.of(rootCategories);   // roots only — each carries its children
    }
}
```

`search()` returns **only the root rows**; the framework expands each branch lazily from the `children` list as the user opens it. The identifier column becomes the tree column, with the expand toggle.

To let users **edit** a node in place, make the CRUD `@SplitCrud` so selecting a row opens its editor in a detail pane. That full pattern — including heterogeneous trees whose nodes edit with different forms, and grouping nodes that are not openable (`viewable = false`) — is documented in [Tree CRUD](/ux-patterns/tree-crud/).

---

Every row starts open and folds from the chevron in its first column, with no round trip; a click
anywhere else on the row still opens the record when the listing has a `rowRoute`. A new search or
filter opens the tree again, so a folded branch never hides a match, and paging keeps what is
folded. A tree has no sortable columns: a flat sort would tear children from their parents.

## Fixing the content height (cards and table)

By default the listing expands to fill the container, which scrolls the whole page. Set `contentHeight` to constrain the card or table area to a fixed height with its own internal scrollbar:

```java
return Listing.builder()
    .gridLayout(GridLayout.cards)
    .contentHeight("400px")
    .build();
```

---

## Practical guide: which layout will I get?

| Situation | Layout |
|---|---|
| Anything you did not configure | table |
| The same listing on a phone | cards; the table if it needs its columns (inline editing, totals, groups, row detail) or says `table` |
| 20 columns and no `gridLayout()` | table (a wide one) — ask for `masterDetail` if that is what you want |
| `gridLayout(GridLayout.cards)`, or `listingType(ListingType.card)` | cards |
| Rows carry a `children` list and `gridLayout(GridLayout.tree)` set | tree (expandable) |

---

## Next

- [Customizing CRUD and listings](/java-user-manual/build/customizing-crud-and-listings/) — restrict capabilities, hide fields, add toolbar buttons
- [Listing row actions](/java-user-manual/build/listing-row-actions/) — per-row `ColumnAction` and `ColumnActionGroup`

**See it live in the Explorer:** [Listing layouts](https://explorer.mateu.io/behaviour/listings/grid-layouts) · [Column widths](https://explorer.mateu.io/behaviour/listings/column-widths) · [Row route (the way into a record)](https://explorer.mateu.io/behaviour/navigation/row-route)
