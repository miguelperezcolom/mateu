# bulk-bar-listing

**Pins:** a listing that asks for a bulk bar (`Listing.bulkBar()` → `CrudlDto.bulkBar: true`,
design/backoffice-components.md §4). The toolbar keeps every action on the wire (`archive`,
selection MANY → `enabledWhen: selectionCount >= 1`, `rowsSelectedRequired`); the flag tells the
renderers to draw the actions that need a selection in a bar shown above the rows while some are
selected ("1 selected · [Archive] · Clear selection") instead of disabled in the toolbar.
