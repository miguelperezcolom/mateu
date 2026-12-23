# bar-cells

**Pins (3.4):** a listing column whose row field is a `Bar` (Java `io.mateu.uidl.data.Bar`, .NET
`Mateu.Uidl.Bar`, Python `mateu_ui.uidl.Bar`, TypeScript `Bar`) is a `bar` column: `dataType: "bar"`.
Every renderer draws the cell as a block on a track — a trace's span on the whole trace's time axis
(a waterfall), a share, a progress — instead of the value's text. The geometry each renderer computes
from the value is pinned by `conformance/client/bar-cells.json`; `bar-cells-search` pins the value's
shape on the rows.
