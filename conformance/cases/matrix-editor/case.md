# matrix-editor

**Pins:** the matrix EDITOR: a section with a free-text `header`, a row with nested `children`
(shaded sub-rows), per-row `editor`s (integer with bounds), a `past` column, a cell `mark` independent
of its fill, per-cell `tooltip`s, client-evaluated `toneRules`, `editMode: "batch"` (edits stay in
`<id>_edits` and travel with the page's Save), `selection: "range"` with a bulk action, and a legend.
