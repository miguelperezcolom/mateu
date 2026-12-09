# dense-header-bulk-bar

**Pins:** a master–detail record (design/backoffice-components.md §4). The `@Section(dense = true)`
section is a FormLayout of 4 columns (unset `columns` → 4), labels never aside, whose data fields are
read-only property CELLS (`propertyCell: true`: label above the plain-text value). The read-only grid
of lines carries its BULK BAR in `bulkActions`: the `@Button(forGrid = "lines")` methods — gone from
the page's button row — as ordinary wire buttons: `confirmLines` (selection MANY, compiled into
`enabledWhen: selectionCount >= 1`, `rowsSelectedRequired`), `cancelLines` (plus a `confirm`), and the
group "More" holding `splitLine` (selection ONE) and `duplicateLines`. The bulk actions are advertised
without `validationRequired` (acting on child rows is no submit of the record).

Worth pinning because each server collects the page's buttons on its own: a port leaving a
`forGrid` button in the button row, or validating it, would draw the bar wrong or refuse it.
