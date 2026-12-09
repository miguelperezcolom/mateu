# matrix-selection

**Pins:** a month × day STRIP built by the helper (Java `MatrixGrid.monthDayStrip`, .NET
`MatrixGrid.MonthDayStrip`, Python `MatrixGrid.month_day_strip`, TypeScript `MatrixGrid.monthDayStrip`):
one row per month (`2026-05` "May 2026"), 31 day columns `d1`…`d31`, the days a month does not have
as `disabled` cells, `selection: "rowRange"` (a date range across months). And the two independent
per-day states — the cell's FILL (`tone`) and its `mark` (the ring) —, `past` days, a per-day
`tooltip` and `icon`, the `legend` (fill and mark entries) and the `selectionActions` (bulk actions
over the selected days, advertised as the page's actions).

Worth pinning because every renderer draws the strip from these members alone, and the helper's
shape (ids, labels, disabled days) is what a selection action reads back.
