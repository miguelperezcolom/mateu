# collection-detail-tree-view

**Pins:** a SECOND request to the `collection-detail-tree` page — the listing's row-open `view`
on a NESTED node (`royal`, two levels down), carrying the row as every renderer sends it. The
node is selected and its detail replaces the empty state in the `detail` slot, in place (no
navigation). The selection rides in the component state under `_selectedId` — the key the
renderers read to mark the open row (mateu-table-crud, Redwood, React Native), so a server that
keeps it under another name leaves the row unmarked.

The selection is also written into the page's URL: the answer's first command is a
`PushStateToHistory` of the request's route with `?item=<id>` (other query parameters kept), so
a reload, a shared link or Back/forward land on the same selection — a route load of
`…?item=<id>` selects it again.
