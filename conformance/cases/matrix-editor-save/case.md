# matrix-editor-save

**Pins:** batch edits joining the host's Save: the page's state carries `allotment_edits`
(`rowId → columnId → value`) and the server reads them as a list of edits (Java `MatrixEdits.from`,
.NET `MatrixEdits.From`, Python `MatrixEdits.from_request`, TypeScript `MatrixEdits.from`), in the
order the state holds them.
