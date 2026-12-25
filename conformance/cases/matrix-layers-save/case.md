# matrix-layers-save

**Pins:** batch edits of a layered grid: each layer's edits travel in the page's state under
`<gridId>_edits_<layerId>` (same shape as `<gridId>_edits`), and the server reads one layer at a
time (Java `MatrixEdits.from(rq, gridId, layerId)`, .NET `MatrixEdits.From(rq, gridId, layerId)`,
Python `MatrixEdits.from_request(request, grid_id, layer_id)`, TypeScript
`MatrixEdits.from(rq, gridId, layerId)`).
