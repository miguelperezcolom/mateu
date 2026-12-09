# record-edit-in-place

The plain products CRUD declared `@RecordPage(editInPlace = true)` (design/backoffice-components.md
A1), opened on a record (`/conformance/crud-in-place/P-001`). What it pins: the record's page IS
its edit form — editable fields, Save and a Reload (`cancel-edit`, which goes back to the record and
reloads it from the store), the unsaved-changes guard on — with no read-only view and no `/edit`
hop. Without the declaration (`crud-view`) the record page stays read-only.

Fixture `InPlaceProductsCrud` (the `crud` fixture's entity and store).
