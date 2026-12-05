# collection-detail

**Pins:** the `CollectionDetail` archetype over a FLAT dataset. The collection side is navigation
through a dataset, so it is drawn by THE listing every renderer already has — wire `Crud`, id
`collection`, `gridLayout: "list"`, not searchable (the page's own Search field filters it) — and
not by a hand-made card list. Its columns are `title` (opens the row: `actionId: "view"`, priority
1), then `caption` and `badges` (status), each only when some row has one. The rows travel in the
fragment's `data.collection` as a listing page (`searchSignature`, `pageSize`, `pageNumber`,
`totalElements`, `content`), each row `id`, `title`, `caption`, `badges` (the chips' labels joined
with " · "). The page's `actions` are NOT pinned (`ACTIONS_UNPINNED` in the three runners): Java advertises
`search`, `view`, `selectCollectionItem` and `filterCollection` through bare `@Action` methods,
in the JVM's method order, which is unspecified — each server's own tests assert the four ids as a
set. The page re-filters through a 400 ms AutoSave trigger.

It also pins the envelope: the archetype is a REFLECTED form in the three servers (a Page around
one section Card holding the Search field and a full-row CustomField with the list/detail
ResponsiveGrid), not a component tree.
