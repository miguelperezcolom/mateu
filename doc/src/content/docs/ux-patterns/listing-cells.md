---
title: Cell icons, tones and parent rows
description: Draw a listing the way a dense back office reads — icons by value, colour by rule, and the parent's columns once per group of child rows.
---

**Status:** ✅ Implemented (3.0.23, `@Experimental`) — every renderer and every backend

## Intent

A back-office list is read at a glance: the booking *type* is an icon, a negative amount is red, a
refund line stands out, and an order with three lines shows its reference and customer once, not
three times. All of it is information about the rows, so it is declared on the row class — no
frontend code.

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages, so wildcard imports of both packages can fail with "reference is ambiguous" —
see [Java imports](/reference/java-imports/).
:::

```java
@ToneWhen(expr = "row.amount < 0", tone = "warning")          // the whole row
public record Line(
    @GroupBy(display = GroupDisplay.SPAN, columns = {"order", "customer"})
    String order,
    String customer,
    @IconFor(value = "HOTEL", icon = "vaadin:bed", label = "Hotel")
    @IconFor(value = "FLIGHT", icon = "vaadin:airplane", tone = "info", label = "Flight")
    String type,
    String item,
    @ToneWhen(expr = "row.amount < 0", tone = "danger")        // this cell
    @Stereotype(FieldStereotype.money)
    double amount) {}
```

### Icons by value — `@IconFor`

Repeat `@IconFor(value, icon, tone, label)` on a column: the cell whose value is `value` draws
`icon`, in `tone` (success, warning, danger, info, neutral) when given, named by `label` for screen
readers and in its tooltip (else the column's value label, else the value). A value with no entry is
drawn as before. Booleans use `"true"`/`"false"`, numbers their decimal text.

### Tone by rule — `@ToneWhen`

`@ToneWhen(expr, tone)` on a **field** tones that cell; on the **row class** it tones the whole row
(the coloured edge and light wash `@RowStatus` draws). Rules are expressions over the row, `row.<field>`,
evaluated in the browser by the same sandboxed evaluator as every other Mateu rule; the first rule
that holds wins, then the column's value tones (`tones:` / `@Status`), then `@RowStatus`. A toned
status column keeps its badge in that tone; any other cell draws its text in the tone's colour, so the
value stays readable.

### The same rules in a record's rows

A list field of a record (`List<ServiceLine> services`) reads like a listing: its columns keep their
type, so dates and money are written in the UI's locale and numbers line up at the end, and
`@IconFor`, `@ToneWhen` and [`@Aggregate`](/ux-patterns/aggregates/) work on its row's fields too.

### Parent columns once per group — `@GroupBy(display = SPAN)`

Rows arrive flat, one per child item, sorted by the group column. With `display = SPAN` no heading
rows are drawn: the columns named in `columns` (the group column when none are named) are shown on
the first row of each group and left blank on the rows that repeat it, and a stronger rule separates
the groups. None of the design systems' grids has real row spans, so this is how every renderer draws
it. The blank cells keep their row: selection, row click and editing act on the row as before.
`@GroupBy` without `display` keeps the group heading rows of [Totals & row grouping](/ux-patterns/aggregates/).

### Bars on a shared axis — `Bar`

A row field typed `Bar` is drawn as a block on a track: from `start` to `start + length` on a scale
from 0 to `scale`, in a tone. Every row uses the same scale, so the column reads as a waterfall: a
trace's spans on its time axis, a share of a total, a progress.

```java
record SpanRow(String span, String service, Bar timeline) {}

// the trace took 6300 ms; this span started 2593 ms in and lasted 3717 ms, and it failed
new SpanRow("charge-payment", "payments",
    new Bar(2593, 3717, 6300, "danger", "+2593 ms · 3.7 s"));

// a progress: from 0 to 40 on a scale of 100
new SpanRow("import", "batch", Bar.percent(40));
```

`tone` is success, warning, danger, info or neutral (`null` uses the accent colour). `label` is the
text alternative: the cell's tooltip and its name for screen readers. Without one, the renderers
write `start – end / scale` (`2593 – 6310 / 6300`). A block that runs past the track is cut at its
edges, and a zero-length span is still drawn as a thin line. Bar columns are not sortable. Vaadin,
Aura, Redwood, Primer, SLDS, UI5, React Native and the IntelliJ plugin draw it.

`Bar` is for listings. On a page or in a record's form, the Java backend doesn't draw the block: the field comes out as
the inputs of its five values, like any nested object. Mark it `@ReadOnly` so that nobody can type in them, or leave it out
of that class.

![A run's trace on Vaadin: each span's bar starts at its offset on the run's time axis, red when it failed](/images/docs/listing-cells/bar-cells-vaadin.png)

![The same trace on Redwood](/images/docs/listing-cells/bar-cells-redwood.png)

## In the other backends and in YAML

| | Java | .NET | Python | TypeScript |
|---|---|---|---|---|
| Icon by value | `@IconFor(value, icon, tone, label)` | `[IconFor(Value, Icon, Tone, Label)]` | `IconFor(value, icon, tone=, label=)` marker | `@iconFor({ value, icon, tone, label })` |
| Cell rule | `@ToneWhen(expr, tone)` on the field | `[ToneWhen(Expr, Tone)]` on the property | `ToneWhen(expr, tone)` marker | `@toneWhen({ expr, tone })` |
| Row rule | `@ToneWhen` on the row class | `[ToneWhen]` on the row class | `@tone_when(expr, tone)` on the class | `@toneWhen` on the class |
| Parent rows | `@GroupBy(display = SPAN, columns)` | `[GroupBy(Display = GroupDisplay.Span, Columns)]` | `GroupBy(display="span", columns=[…])` | `@groupBy({ display: "span", columns })` |
| Bar | a `Bar` field (`new Bar(start, length, scale, tone, label)`, `Bar.percent(p)`) | a `Bar` property (`new Bar(Start, Length, Scale, Tone, Label)`, `Bar.Percent(p)`) | a `Bar` field (`Bar(start, length, scale, tone, label)`, `Bar.percent(p)`) | `@type(Bar)` (`new Bar(start, length, scale, tone, label)`, `Bar.percent(p)`) |

YAML: a `GridColumn` takes `icons:` (value → `{icon, tone, label}`) and `toneWhen:` (a list of
`{expression, tone}`) and `dataType: bar` (the row value is `{start, length, scale, tone, label}`);
a `Listing` takes `rowToneWhen:`, `groupDisplay: SPAN`, `groupColumns:`.

## Wire

`GridColumn.icons`, `GridColumn.toneWhen`, `Crud.rowToneWhen`, `Crud.groupDisplay` (`"span"`),
`Crud.groupColumns` — all absent unless declared (conformance cases `cell-icons-tones`, `group-span`;
how a renderer applies them: `conformance/client/tone-rules.json`, `group-span.json`). A bar column is
`GridColumn.dataType: "bar"`, its row value `{start, length, scale, tone, label}` with the empty parts
left out (cases `bar-cells`, `bar-cells-search`; where the block goes: `conformance/client/bar-cells.json`).

## Related

- [Totals & row grouping](/ux-patterns/aggregates/) — totals, group subtotals and the summary band
- [High-density screens](/ux-patterns/high-density/) — compact density for the whole app
