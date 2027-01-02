---
title: "Grids"
---

Grids display collections of data.

## Example

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
@UI("")
public class Users {

  List<User> users = userService.findAll();

}
```

Mateu renders a table automatically.

## Key idea

Collections = tables.

## Column widths

Annotate a column field with [`@ColumnWidth`](/java-ui-definition/annotations/layout/#columnwidth) to pin it to a fixed width. Columns with an explicit width no longer flex-grow, so the unannotated columns share the remaining space — annotate the narrow columns (codes, flags, dates) and leave the free-text column unannotated.

```java
record GuestRow(
    @ColumnWidth("9rem") String lastName,
    @ColumnWidth("4rem") String paxType,
    String observations            // no width → fills the rest
) {}
```

Use `@ColumnWidth("auto")` to make a column **size to its content** (header + widest cell) instead
of a fixed width. It never truncates and adapts to the current density, so it's the right choice for
short code/flag columns on a grid that is shown both in compact and non-compact screens (a fixed
`3rem` can truncate to `"A."` once the extra padding of a non-compact layout eats the width).

```java
record GuestRow(
    @ColumnWidth("9rem") String lastName,
    @ColumnWidth("auto") String paxType,   // as wide as "Pax" / "AD" needs
    @ColumnWidth("auto") String mealPlan,
    String observations                     // no width → fills the rest
) {}
```

## Row selection (`@OnRowSelected`)

Annotate a grid field with `@OnRowSelected("method")` to run a method when the user selects a row.
The selected row is auto-injected (typed as the row class), and it works on read-only grids — the
natural way to build a master/detail screen.

```java
@Stereotype(FieldStereotype.grid)
@OnRowSelected("onGuestSelected")
List<GuestData> guests;

Object onGuestSelected(GuestData guest, HttpRequest httpRequest) {
    return UICommand.dispatchEvent("pax-selected", guest.getCardex());
}
```

Add a `shortcut` base to select rows by position from the keyboard — the base combo plus a digit
selects that row (`ctrl+shift+1` → first row … up to the ninth; top-row digits or numeric keypad):

```java
@OnRowSelected(value = "onGuestSelected", shortcut = "ctrl+shift")
List<GuestData> guests;
```

## A button in every row

A component of type `ColumnAction` draws a button in the row. Pressing it runs the method of the page with that name, and the row is its parameter. It works the same in a listing and in a list inside a form:

```java
@UI("/account")
public class Account {

    public record Line(String id, String concept, ColumnAction move) {}

    @ReadOnly
    List<Line> lines = List.of(new Line("1", "Bar", new ColumnAction("move", "Move")));

    @Action
    Message move(Line line) {
        return new Message("Moved " + line.concept());
    }
}
```

`ColumnActionGroup` draws several behind one menu button.

## Editing the rows of a list: in the row or in a form

An editable list inside a form (a `List<Row>` field) is edited **in its rows** or in a **detail
form** beside or below the grid. When the app says nothing, Mateu picks one with a single rule, the
same in Java, .NET, Python and TypeScript:

- **in the row** when the row has **1 to 5 fields to fill in**, each of a plain type with an in-cell
  editor: text, a number (also `@Stereotype(money)`), a boolean, a date, or an enum shown as a
  choice. Read-only columns are shown and do not count;
- **in a form** otherwise: more than five such fields, or any multi-line text, upload, date-time,
  time, lookup or searchable field, nested list or object, a field hidden in the list or in the
  editor (`@HiddenInList`, `@HiddenInCreate`, `@HiddenInEditor`, a conditional `@Hidden`), a
  `@Details`, `@EditableOnlyWhenCreating`, `@GeneratedValue`, `@Disabled`, `@DisabledUnless`,
  `@ReadOnlyUnless` or `@EyesOnly` field, or a row class with its own buttons or toolbar.

Edited in the row, "+" adds an empty row and puts the focus in its first cell; Tab moves through the
cells, Enter goes down the column (and adds a row after the last one), Escape puts back what the
cell held. A cell whose constraint fails (`@NotEmpty`, `@Min`…) shows its message in the cell, and
the form's save is refused until it is fixed. A row added and left completely empty is dropped when
the form is saved. Where the cells do not fit side by side (a phone), every row is shown as a small
stacked form with its labels.

**A list with the rows it has.** `@NotCreatable` on the list takes away "+" (and Enter on the last row
adds none); `@NotDeletable` takes away the remove button. Use them where the number of rows is decided
elsewhere: the two guests of a booking, the lines of a count, a checklist.

```java
@NotCreatable @NotDeletable
List<GuestData> guests;
```

They say what the screen offers; check in the backend what the save brings. Vaadin and Redwood follow
them; in YAML and the fluent `FormField` they are `rowsNotCreatable` and `rowsNotDeletable`.

**Any explicit choice wins.** To keep a list in a form, declare it:

```java
@DetailFormCustomisation(position = FormPosition.right)   // or modal, bottom…
List<OrderLine> lines;
```

`@MasterDetail` and `@OnRowSelected` also keep the form. In .NET, Python and TypeScript the same
declaration is `[DetailForm]`, `DetailForm()` (in `Annotated`) and `@detailForm()`; in
YAML and the fluent `FormField` the `inlineEditing` flag is set explicitly and the rule is not
applied.

**If a row has a field some users may not see or change, give the row class a visible `id`.** Without
it, some saves are refused because the rows can't be told apart: see
[lists whose rows hide something](/java-user-manual/advanced/security/#lists-whose-rows-hide-something).

## Inline editing (`@InlineEditing`)

Annotate the list field with `@InlineEditing` to edit the rows **directly in the grid cells** whatever
their number and types — no detail form, no per-row "Edit" button. See the
[Editable table](/ux-patterns/editable-table/) pattern for when to reach for it.

```java
@InlineEditing
@Stereotype(FieldStereotype.grid)
List<OrderLine> lines;
```

Each column becomes an editable input based on its field's real Java type:

| Type | Editor |
|---|---|
| `String` | text field |
| `int` / `Integer` / `long` | integer field |
| `double` / `BigDecimal` / `@Stereotype(money)` | number field |
| `boolean` | checkbox |
| `enum` | combo box (the enum constants) |
| `LocalDate` | date picker |
| `LocalTime` | time picker |
| `LocalDateTime` | date-time picker |
| `@Lookup` (reference) | combo box with **remote search-as-you-type** (the lookup's `LookupOptionsSupplier`); stores the id, shows the label |

A field marked `@ReadOnly` stays display-only. Edits travel back in the normal component state, so
they are **persisted when the enclosing form's next action runs** (a save/submit, or any developer
action that reads the list) — there is no per-cell save.

![Inline editing — order lines edited directly in the grid cells](/images/docs/inline-editing.png)

## Choosing the layout (`gridLayout()`)

A declarative listing (a `Listing<Row>` class) can force how its rows are laid out by overriding `gridLayout()`. By default (`GridLayout.auto`) a listing is a plain **table**, whatever the number of columns; only on a phone are its rows drawn as [cards](/java-user-manual/build/listing-layout/), unless it needs its columns or says `table`. Return `GridLayout.list`, `cards`, `masterDetail` or `tree` to get another layout (or `table` to say so explicitly):

```java
@UI("/arrivals")
public class Arrivals implements Listing<ArrivalRow>, Searchable, Filterable<ArrivalFilters> {

    @Override
    public GridLayout gridLayout() {
        return GridLayout.table;   // always a classic table
    }

    @Override
    public ListingData<ArrivalRow> search(SearchRequest request, HttpRequest httpRequest) { ... }
}
```

A row class that drives a list/master-detail layout should mark its identifier column with `@Priority(value = 1, identifier = true)` so each row has a visible label.

## URL-based pagination and sorting

CRUD and listing pages sync their pagination, sort, and filter state to the browser URL. This means:

- Sharing or bookmarking a URL preserves the exact page, sort order, and active filters.
- Navigating back in the browser restores the previous listing state.
- Deep-linking directly to `?page=2&sort=name:asc` opens the listing at that page and sort.

The URL parameters are read automatically on component load; no extra code is needed in `search()`.

```
/customers?page=2&sort=lastName:asc
/orders?page=0&sort=createdAt:desc&status=PENDING
```

Query parameters that match filter field names in the `Filters` class are applied to the filter form as well.

**See it live in the Explorer:** [Grid, GridColumn & GridGroupColumn](https://explorer.mateu.io/components/listings-and-data/grid)
