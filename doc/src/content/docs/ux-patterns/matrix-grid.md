---
title: Matrix grid
description: Rows of metrics or types by columns of dates, in collapsible sections, with cells that open an action and rows edited in place — the shape of an availability or forecast grid.
---

**Status:** ✅ Implemented

![A matrix grid: availability per room type and day, in collapsible sections](/images/docs/matrix-grid/property-availability.png)

## Intent

Some screens are not a list of records but a **matrix**: what you are looking at is a value at the crossing of a row (a metric, a room type, a product) and a column (a date). Hotel availability, a sales forecast, a staffing plan. A listing grid cannot say "click *this* cell" or "edit the value for Tuesday", and a form has no columns. OPERA Cloud's **Property Availability** is the reference: house totals, availability by room type and controls by date, sections that fold, figures that open the day, and an overbooking row edited in place.

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Return a `MatrixGrid`:

```java
MatrixGrid.builder()
        .rowHeaderLabel("Room type")
        .cellActionId("openDay")          // a link cell runs it
        .editActionId("setOverbooking")   // an edited cell commits through it
        .columns(dates.stream().map(d -> new MatrixColumn(
                d.toString(), "Sat 17", "Oct 2026", weekend(d) ? "neutral" : null)).toList())
        .sections(List.of(
                MatrixSection.builder().id("types").title("Availability by room type").rows(List.of(
                        MatrixRow.builder().id("STD").label("STD").cells(List.of(
                                new MatrixCell("8", null, true),
                                new MatrixCell("-1", "danger", true))).build())).build(),
                MatrixSection.builder().id("controls").title("Controls").collapsed(true).rows(List.of(
                        MatrixRow.builder().id("ob:STD").label("Overbooking STD").editable(true)
                                .cells(List.of(MatrixCell.of(0), MatrixCell.of(2))).build())).build()))
        .build();
```

Both actions receive the cell as parameters — `_rowId`, `_columnId`, `_value` — so the `@Action` method knows which cell it was:

```java
@Action
public Object setOverbooking(HttpRequest rq) {
    var p = rq.runActionRq().parameters();
    overbooking.put(p.get("_rowId") + "@" + p.get("_columnId"), Integer.parseInt((String) p.get("_value")));
    return this;   // re-render: the availability rows recompute
}
```

### The pieces

| Record | Holds |
|---|---|
| `MatrixColumn(id, label, group, tone)` | consecutive columns with the same `group` (the month) get a spanning header; `tone` tints the column (weekends) |
| `MatrixSection(id, title, collapsed, rows)` | a collapsible group of rows; a blank `title` puts its rows at the top level |
| `MatrixRow(id, label, cells, editable, emphasis)` | one cell per column (the server pads or cuts to the column count); `editable` cells are edited in place; `emphasis` for totals |
| `MatrixCell(value, tone, link)` | `tone` — `info`, `success`, `warning`, `danger`, `neutral` — wins over the column's; `link` runs `cellActionId` |

Folding sections is client-side state and survives the re-render that follows an edit. An edit that leaves the value unchanged sends nothing.

### Sizes, density and colours

Nothing to declare: on Vaadin and Vaadin Aura the grid fits itself to its content and to the window.

- **Columns.** From 13 columns on, the grid is drawn as a calendar: it spans the page and its days
  share the width, as narrow as their figures allow. A month of 31 days fits at 1440 px. Headings of two
  short words ("M 17") are stacked, the weekday over the day. With fewer columns each one keeps a
  comfortable width.
- **Rows** follow the [density](/ux-patterns/high-density/): in the compact density a row is about 24 px high.
- **Height.** The grid takes the room left in the window under it and scrolls inside, with its headings
  and row labels in view.
- **Tones.** `danger` is a solid fill with white figures, so a closed day stands out from an open one
  in light and in dark; `warning`, `info` and `success` are soft fills. Keep `danger` for what is really
  closed or below zero, and always add an icon, a figure or a `tooltip`: colour is never the only sign.

## Month × day strips, matrix editors and spreadsheet grids

The same component covers three more back-office shapes. Everything below is **experimental** (`@Experimental`) and optional: a grid that declares none of it looks and behaves as before.

### A month × day strip

Rows are months, columns are the days 1–31, and each day carries **two independent states**: its fill (`tone`) and a ring (`mark`). A day a month lacks (31 February) is drawn blank and can never be picked; a day already gone is greyed (`past`).

```java
MatrixGrid inventory() {
    return MatrixGrid.monthDayStrip("inventory", YearMonth.of(2026, 5), YearMonth.of(2026, 7), day ->
            MatrixCell.builder()
                .tone(closed(day) ? "danger" : null)          // the fill
                .mark(onRequest(day) ? "warning" : null)      // the ring, independent of the fill
                .tooltip(onRequest(day) ? "On request" : null)
                .past(day.isBefore(LocalDate.now()))
                .build())
        .toBuilder()
        .legend(List.of(
            MatrixLegendItem.fill("Closed", "danger"),
            MatrixLegendItem.mark("On request", "warning")))
        .selectionActions(List.of(new MatrixSelectionAction("stopSell", "Stop sell", "lock")))
        .build();
}

boolean closed(LocalDate day) { ... }       // your rules
boolean onRequest(LocalDate day) { ... }

public Message stopSell(HttpRequest rq) {
    List<LocalDate> days = MatrixSelection.dates(rq, "inventory");   // the selected range, as dates
    ...
}
```

The strip selects in **reading order** (`selection = rowRange`): click the 28th of May, Shift+click the 3rd of June and the six days in between are selected. While days are selected a **Selection** bar shows how many and one button per `selectionActions` entry, and stays in view while you scroll; dragging over the days selects cells, never their text; the action receives the selection (`MatrixSelection.from(rq, id)` as cells, `.dates(rq, id)` as dates).

### A matrix editor

Rows can nest **sub-rows** (`MatrixRow.children`), drawn indented and shaded under their parent, which folds them. Cells are edited with a typed editor (`MatrixEditor.integer(min, max)`, `.number()`, `.text()` — on the column or the row, the column's wins); a refused value keeps the editor open.

With `editMode(MatrixEditMode.batch)` edits do not run an action each: they stay on the page (marked as changed, and the page counts as having unsaved changes) and travel with the page's own **Save**, where `MatrixEdits.from(rq, id)` reads them. Pasting a block copied from a spreadsheet (Ctrl/⌘+V) fills the cells from the selected one.

```java
MatrixGrid allotment() {
    return MatrixGrid.builder()
        .id("allotment")
        .editMode(MatrixEditMode.batch)
        .selection(MatrixSelectionMode.range)
        .toneRules(List.of(new MatrixToneRule("value < 0", "danger")))   // evaluated in the browser, live
        .columns(List.of(new MatrixColumn("mon", "Mon"), new MatrixColumn("tue", "Tue")))
        .sections(List.of(MatrixSection.builder().title("Rooms").header("Contract 2026 · net rates")
            .rows(List.of(MatrixRow.builder().id("double").label("Double").editable(true)
                .cells(List.of(MatrixCell.of(12), MatrixCell.of(10))).build()))
            .build()))
        .build();
}

public Message save(HttpRequest rq) {
    for (var edit : MatrixEdits.from(rq, "allotment")) {
        allotments.put(edit.rowId(), edit.columnId(), edit.value());   // your own store
    }
    return Message.success("Allotment saved");
}
```

`toneRules` colour a cell from its value as the user types (`value` is a number when the text reads as one; `row` and `column` are the ids); the first rule that matches wins over the server's tone. A section can carry free text on its header line (`MatrixSection.header`).

### A spreadsheet grid

`attributeColumns` add frozen columns after the row label, read from each row's `attributes`; `rowFilter(true)` puts a **Filter rows** box above the grid (it matches labels and attributes and keeps a match's parents and sub-rows); `addColumnActionId` + `addColumnLabel` add a header button after the last column — its action answers the grid with the new column.

### The new pieces

| Member | Meaning |
|---|---|
| `MatrixCell.mark`, `icon`, `tooltip`, `disabled`, `past` | ring tone, icon, hover/accessible text, a cell that does not exist, a day already gone |
| `MatrixColumn.past`, `editor` | a whole column already gone; the column's editor |
| `MatrixRow.children`, `collapsed`, `editor`, `attributes` | sub-rows; starts folded; the row's editor; values for `attributeColumns` |
| `MatrixSection.header` | free text after the section's title |
| `MatrixGrid.selection` | `cell`, `range` (rectangle) or `rowRange` (reading order) |
| `selectionActions`, `selectionActionId` | the Selection bar's buttons; an action run on every selection change |
| `editMode` | `batch`: edits join the page's Save |
| `toneRules`, `legend`, `rowFilter`, `attributeColumns`, `addColumnActionId`, `addColumnLabel` | as above |

On the page the selection and the edits live in the state as `<gridId>_selection` (`[{rowId, columnIds}]`, never counted as unsaved) and `<gridId>_edits` (`{rowId: {columnId: value}}`). Keyboard: arrows move, Shift+arrows extend, Space selects, Ctrl/⌘+Space toggles, Escape clears; Enter, F2 or typing edits; Enter and Tab commit and move.

The C#, Python and TypeScript backends offer the same members and helpers (`MatrixGrid.MonthDayStrip` / `month_day_strip` / `monthDayStrip`, `MatrixSelection`, `MatrixEdits`).

## Layers and a paged date window

Since 3.4 (experimental): a cell can hold **several values**, and the user picks which ones the grid shows. Think room types × dates with *Allotment*, *Sold*, *Available* and *Rate*, or products × weeks with *Forecast*, *Ordered* and *Delivered*.

```java
MatrixGrid stock(LocalDate from) {
    var days = IntStream.range(0, 14).mapToObj(from::plusDays).toList();
    return MatrixGrid.builder()
        .id("stock")
        .rowHeaderLabel("Room type")
        .editMode(MatrixEditMode.batch)
        .layers(List.of(
            MatrixLayer.builder().id("allotment").label("Allotment").editable(true)
                .editor(MatrixEditor.integer(0, null)).build(),
            new MatrixLayer("sold", "Sold"),
            MatrixLayer.builder().id("available").label("Available").hidden(true).build(),
            MatrixLayer.builder().id("rate").label("Rate").editable(true).hidden(true)
                .editor(MatrixEditor.number()).build()))
        .windowActionId("moveWindow")                 // draws « and »
        .windowStart(from.toString())                 // comes back as _windowStart
        .windowLabel(from + " – " + from.plusDays(13))
        .columns(days.stream().map(d -> new MatrixColumn(d.toString(), d.getDayOfMonth() + "")).toList())
        .sections(List.of(MatrixSection.builder().rows(roomTypes().stream().map(type ->
            MatrixRow.builder().id(type.id()).label(type.name()).editable(true)
                .cells(days.stream().map(day -> MatrixCell.ofLayers(Map.of(
                    "allotment", type.allotment(day),
                    "sold", type.sold(day),
                    "available", type.allotment(day) - type.sold(day),
                    "rate", type.rate(day)))).toList())
                .build()).toList()).build()))
        .build();
}
```

- **Picking layers.** With two or more layers the grid's toolbar shows one toggle per layer (a group named *Layers*; each toggle says whether it is pressed). Choosing happens in the browser, without asking the server. With one layer shown, every cell shows that layer's value. With several, each row is drawn as one sub-row per layer, in the order the layers are declared: the first sub-row shows the row's name and the layer's, the others show the layer's name, and each cell is read as "Double · Sold, Tue 12: 4". The last layer shown cannot be turned off. The grid starts with the layers that are not `hidden` and then remembers the user's choice for that grid id (in the browser's `localStorage`, and in the device's storage on React Native).
- **Values.** `MatrixCell.values` holds the value of each layer, by layer id (`MatrixCell.ofLayers(map)` builds one). A cell's plain `value` is still the value of the **first** layer when `values` does not name it, so an existing grid gains layers without changing its cells. Clients that know nothing about layers keep showing the first one.
- **Editing.** A cell can be edited in a layer when its row is `editable` and the layer is too. The layer's `editor` wins over the row's (the column's still wins over both). An immediate edit (`editActionId`) also gets `_layer`. In batch mode each layer's edits are kept under their own state key, `<gridId>_edits_<layerId>`, and the page's Save reads them one layer at a time:

```java
public Object save(HttpRequest rq) {
    for (var e : MatrixEdits.from(rq, "stock", "allotment")) allotments.put(e.rowId(), e.columnId(), e.value());
    for (var e : MatrixEdits.from(rq, "stock", "rate")) rates.put(e.rowId(), e.columnId(), e.value());
    return List.of(this, Message.success("Saved"));
}
```

  The edits of a layer you have turned off stay where they are, and are saved with the rest. A selection always names the real rows (`MatrixSelection.from` works as before): selecting a cell in any layer's sub-row selects that row's cell.
- **Paging the window.** `windowActionId` draws **«** and **»** (named *Previous period* and *Next period*) around `windowLabel`. A click runs the action with `_direction` (`previous` or `next`) and the grid's `windowStart` as `_windowStart`. `MatrixWindow.step(rq)` returns -1 or +1 and `MatrixWindow.start(rq)` returns the start. The action answers with the page drawn for the new window, like any refresh: keep the window start in the page's state, move it and return `this`. The layers the user picked stay picked.

```java
LocalDate from = LocalDate.of(2026, 5, 11);    // page state

public Object moveWindow(HttpRequest rq) {
    from = from.plusWeeks(2L * MatrixWindow.step(rq));
    return this;
}
```

| Member | Meaning |
|---|---|
| `MatrixGrid.layers` | `MatrixLayer(id, label, editable, hidden, editor)`: the values a cell holds; `hidden` starts it turned off |
| `MatrixCell.values` | `layerId → value`; `value` is the first layer's when absent |
| `MatrixGrid.windowActionId`, `windowStart`, `windowLabel` | « / » run the action with `_direction` and `_windowStart`; the label between them |
| `MatrixEdits.from(rq, gridId, layerId)`, `MatrixEdits.stateKey(gridId, layerId)` | a layer's batch edits, kept under `<gridId>_edits_<layerId>` |
| `MatrixWindow.step(rq)`, `MatrixWindow.start(rq)` | -1 / +1 (0 when not paging), the window start the grid was drawn with |

C#: `new MatrixLayer("allotment", "Allotment") { Editable = true }`, `MatrixCell.OfLayers(…)`, `MatrixEdits.From(rq, "stock", "allotment")`, `MatrixWindow.Step(rq)` / `Start(rq)`. Python: `fluent.MatrixLayer("allotment", "Allotment", editable=True)`, `MatrixCell.of_layers(…)`, `MatrixEdits.from_request(request, "stock", "allotment")`, `MatrixWindow.step(request)` / `start(request)`. TypeScript: `{ id: "allotment", label: "Allotment", editable: true }`, `MatrixCell.ofLayers(…)`, `MatrixEdits.from(rq, "stock", "allotment")`, `MatrixWindow.step(rq)` / `start(rq)`.

The client rules (which layers are shown, how rows are drawn, where edits go) are pinned by `conformance/client/matrix-layers.json`, which the web, Redwood and React Native renderers all run. The wire is pinned by the cases `matrix-layers`, `matrix-layers-save` and `matrix-layers-window`.

## Where it works

Every renderer draws the whole matrix surface, the wave 2 additions included (two-state cells, legend, tooltips, greyed past days, sub-rows, range selection with its actions, batch edits that ride the page's Save, row filter and "add column"). The web renderers, Redwood and React Native also draw layers and the paged window (3.4):

- **Vaadin** and **Vaadin Aura** — the shared `mateu-matrix-grid` element (sticky headers and row labels; double click, Enter or F2 to edit, with the cell's value selected so typing replaces it, as in a spreadsheet; Escape cancels; drag or Shift+click selects a range, Ctrl/Cmd+click toggles a cell; paste a block from a spreadsheet).
- **Primer**, **UI5** and **SLDS** — the React renderers' matrix, same gestures and the same accessible names.
- **Redwood (Oracle VB)** — painted by JET's own **`oj-data-grid`** over a `RowDataGridProvider`: the sections are tree rows with JET's disclosure icon (exposed as a button named after its row), the month a nested column header, and editing is the grid's cell edit mode (F2 / Enter / typing; non-editable cells are read-only through `cell.editable`). Range selection follows JET's rectangles and Ctrl-toggle; "add column" sits in a bar above the grid.
- **React Native** — a fixed label column with horizontally scrolling cells; selection by tap and long press; no paste.
- **IntelliJ plugin** — no layers or window paging yet: it draws each cell's first layer (its plain `value`) and no « / ». A `JBTable` with a row header (the sub-row toggle is that header cell); "add column" sits in a toolbar above the grid; Enter on a cell that is not being edited moves down, as in Swing tables; past cells cannot be selected.
- Also available from the C# (`new MatrixGrid { … }`), Python (`fluent.MatrixGrid(…)`) and TypeScript backends.

## Related

- [Planning board](/ux-patterns/planning-board/) — resources × days with draggable bars, when the cells are bookings rather than figures
- [Editable table](/ux-patterns/editable-table/) — editing records, not a matrix of values

**See it live in the Explorer:** [MatrixGrid](https://explorer.mateu.io/components/visualisation/matrix-grid)
