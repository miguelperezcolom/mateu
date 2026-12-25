# matrix-layers

**Pins:** a matrix grid with LAYERS and a paged date window (3.4). The grid declares `layers`
(`id`, `label`, `editable`, `hidden`, `editor`) and every cell carries `values` keyed by layer id; a
cell whose plain `value` is set (and `values` does not name the first layer) keeps that value as the
first layer's. `windowActionId`, `windowStart` and `windowLabel` draw « / » around the label.

Which layers are SHOWN is the user's choice, in the browser (no round trip, remembered per grid):
the client corpus `conformance/client/matrix-layers.json` pins that part.

A cell's value of a layer the grid does NOT declare never travels (every fixture's cells hold a `cost`
that no layer names), and in a grid with no layers no `values` do (`matrix-selection`): a page leaves a
layer out for who may not see it.
