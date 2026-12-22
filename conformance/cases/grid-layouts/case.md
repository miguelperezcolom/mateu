# grid-layouts

**Pins:** a listing that lets the USER switch its results between layouts (`Listing.gridLayouts()`
→ `CrudlDto.gridLayouts: ["table", "list", "cards"]`), the first one being the default the
listing opens with (`gridLayout: "table"`). The renderers draw a view switcher in the listing's
toolbar, re-draw the rows already fetched in the chosen layout without a server round trip, and
remember the choice per listing (and in a saved view, under the reserved `_gridLayout` key).

Only `table`, `list`, `cards` and `masterDetail` are choices (`auto` is no layout, `tree` is a shape
of the data); a declared `gridLayout` the list leaves out is offered first; fewer than two choices
leave `gridLayouts` off the wire. React Native offers the choices it draws (`list`, `cards`; `table`
and `masterDetail` fall back to the list there).
