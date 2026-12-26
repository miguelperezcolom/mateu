# A denser mode, opt-in

Status: approved with the recommendations of *Open questions*, for 3.4. Steps 1 (Redwood forms, tables, matrix
grid and planning board) and 2 (the rest of Redwood, the client cases and every backend) are done; step 3 is not.

## The need

Back-office staff who work a full day on one screen (reservations, rates, invoice entry) prefer more
rows and fields in sight over air. `@App(density = COMPACT)` exists, but it is a spacing change: on
Redwood the fields keep their full height because their label lives inside them, and no text gets
smaller. A form of 20 fields still does not fit in a laptop window.

## How an app turns it on

A third level of the enum that exists, so nothing is added to `@App`:

```java
@App(density = Density.DENSE)
```

- YAML `density: dense`, .NET `Density.Dense`, Python `density="dense"`, TypeScript `density: "dense"`.
  On the wire `AppDto.density: "dense"`.
- Never inferred and never a default. `DEFAULT` and `COMPACT` do not change.
- A renderer that does not know the value draws the ordinary density: that is what
  `conformance/client/density.json` says today for an unknown one. An app that wants *compact* as the
  fallback cannot say so in the first version.
- `densityToggle` keeps its two states: the app's own level, or the ordinary one. In a dense app the
  switch reads "Dense view".
- Below 768px, or with a coarse pointer, dense is drawn as compact: a finger needs the height.
- `@Compact` on a page of a dense app changes nothing (the denser one wins).

On the page the value is `data-mateu-density="dense"` on the document root, as `compact` is today.

## Tokens

| What | Ordinary (Redwood) | Dense |
|---|---|---|
| Label of a field | inside the field | above it, 11px |
| Text of a field | 16px | 13px |
| Height of a field | 52px | 26px |
| Height of a button | 44px | 26px |
| Row of a table | 48px | 24px |
| Item of a list (title and caption) | 63px | 36px |
| Gap between form rows | 24px | 8px |
| Gap between sections | 32px | 16px |
| Page title | unchanged | one step down |

The field, button, table row and list item heights and the field's text were measured on a 1440px
window; the gaps are Redwood's spacing scale and are to be measured before the work starts. No target goes under
24 × 24px (WCAG 2.5.8), so 24px is the floor for anything that can be clicked. Text stays in `rem`, so
the browser's zoom and font size still apply (1.4.4), and contrast does not change.

## Components

1. **Forms**: labels above, field height, gaps, and one more column where the width allows it. Most of
   the gain is here.
2. **Tables**: `Listing`, editable grids, `MatrixGrid`, `PlanningBoard` rows.
3. **Lists**: `CollectionDetail`, to-do list, the phone's list items (compact there).
4. **Buttons, chips, badges, tabs, pager and filter bar**, so a toolbar is as tall as a field.
5. **Shell**: header and menu entries.

Left as they are: welcome and hero pages, wizards, dashboards' cards, dialogs' titles, charts.

## Renderers

| Renderer | How | Effort |
|---|---|---|
| Redwood | the token block in `app.css` beside the compact one, plus the form projection (`poc/core/content.mjs`) for the label's place. JET text inputs refuse `label-edge="top"`: the layout sets it and the inputs take `provided` | high |
| Vaadin (Lumo, Aura) | labels are already above, and Lumo's compact preset already goes to about 22px, below the 24px floor: dense adds the smaller text and must keep the floor | low |
| UI5 | its own compact class is about this dense; dense adds the text size | low |
| Primer, SLDS | their small control sizes, condensed tables and the smaller text | medium |
| React Native | compact: it is a touch screen (done in step 2) | none |
| IntelliJ | the IDE's own compact mode decides; dense is read as compact (done in step 2) | none |

## Order of work

1. Redwood forms and tables behind the enum value, on a back-office form and a long listing. Measure how
   many fields and rows fit at 1440 × 900 before and after. Stop if a form gains less than a third.
2. The rest of Redwood, then the cases in `density.json` and the other backends.
3. The other web renderers.

Every step needs the accessibility suite and the text at 200% zoom in dense, because fixed heights are
what usually cuts text.

## What step 1 measured

Redwood, 1440 × 900, the first screen without scrolling:

| Screen | Ordinary | Dense |
|---|---|---|
| Invoice form, 7 fields: height | 320px | 193px (40% less) |
| Invoice form: editable lines that fit under it | 3 | 7 |
| Create form with 14 fields: fields in sight | 8 | 11 |
| Listing: rows in sight | 11 | 20 |
| Planning board, 28 days: rooms and days in sight | 11 and 21 | 20 and 28 |
| Rate grid, 31 days: rows and days in sight | 8 and 10 | 16 and 31 |

What it taught:

- Most of a form's gain is not the field's height but the help line reserved under each one: dense
  keeps none, so a field moves what is below it when it shows an error.
- A month of days leaves 37px a column at 1440px. Cells there are 11.5px, not 13px: "Closed" and "129 €"
  still fit, a four-figure price with its currency makes the grid scroll.
- The level is decided again when the window crosses 768px. Where a label goes and how wide a day is are
  projected, not CSS, so the content on screen is projected again, with what was typed in it.

## Accessibility of step 1

Checked on Redwood in dense: axe (WCAG 2.2 A and AA), the renderer's accessibility probe, the browser
tasks and the screen catalogue. What it found, now fixed:

- Text spacing (WCAG 1.4.12). A dense day column has no room to spare, so with the reader's own spacing the
  prices and the day headers were cut in half. Columns and header now measure that spacing, and the grid
  scrolls instead.
- Target size (WCAG 2.5.8). Checkboxes and radios were 21 and 23px high; they are 24px.
- The row's menu was taller than its row and the cell cut its dots.

## What step 2 did

- Redwood: section forms put the labels on top too; menu entries, tabs, the record's anchor menu, the page
  header, section headers, filter chips and to-do cards are smaller. Left as they are, besides the list
  above: the calendar toolbar and the bottom navigation bar on a phone (it is touch-sized).
- `density.json` has the dense cases. A client without dense reads `expectedWithoutDense`: the other web
  renderers, React Native and IntelliJ draw dense as compact, not as the ordinary density.
- Python, .NET and TypeScript accept `DENSE` in code and `dense` in any case in YAML, and send
  `"density": "dense"`.

Redwood, 1440 × 900: the height of one element, or of the whole page for a screen:

| Screen | Ordinary | Dense |
|---|---|---|
| Menu entry | 48px | 28px |
| Record's anchor menu entry | 53px | 31px |
| Page header | 88px | 68px |
| Record with tasks | 1556px | 1009px |
| Form with sections | 1901px | 1498px |
| Simple listing | 1671px | 1013px |
| To-do list | 1285px | 1088px |

Accessibility, on Redwood and on the gallery served by Python and TypeScript. What it found, now fixed:

- A date range's two ends are not the form layout's own children, so with labels on top they had no
  name. They keep their label inside.
- A field's own buttons were pulled up into the help line dense does not keep, so they covered the
  field's edge and were under 24px high (WCAG 2.5.8).
- Sections one under another are pulled up in ordinary density to take back Spectra's closing gap and
  a form's help line. Dense has neither, so a section was drawn over the end of the one before. Not
  in dense now. axe does not see this: each screen was also checked for blocks drawn over others.

## Open questions

- **Name.** `DENSE` reads well beside `COMPACT` but does not say which is denser. Recommendation: keep it
  and say so in the javadoc.
- **Raise `COMPACT` instead of adding a level?** It would change apps that already use it. Recommendation: no.
- **Should the user choose among three levels?** Recommendation: not in the first version.
