# grid-field

Pins the grid field contract: a List of nested rows renders as a form field with dataType "array", stereotype "grid", one GridColumn per row-type field, rows identified by itemIdPath "_rowNumber", and the initial rows riding as camelCase dicts. @OnRowSelected binds the row click on the wire (onItemSelectionActionId) and forces the action to be advertised in the component's actions list — without that advertisement the renderer silently drops the click, which is exactly the kind of gap that only shows up when a port forgets it. This is the master/detail entry point, so the three backends must agree on the column set and the selection wiring, not just on scalar fields.

A row click of its own (@OnRowSelected) also keeps the rows out of in-place editing (see grid-field-in-place).
