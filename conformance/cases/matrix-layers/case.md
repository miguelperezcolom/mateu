# matrix-layers

**Pins:** a matrix grid with LAYERS and a paged date window (3.4). The grid declares `layers`
(`id`, `label`, `editable`, `hidden`, `editor`) and every cell carries `values` keyed by layer id; a
cell whose plain `value` is set (and `values` does not name the first layer) keeps that value as the
first layer's. `windowActionId`, `windowStart` and `windowLabel` draw « / » around the label.

Which layers are SHOWN is the user's choice, in the browser (no round trip, remembered per grid):
the client corpus `conformance/client/matrix-layers.json` pins that part.
