# bound-dialog

The Prices level's `editRates` action answers a dialog BOUND to that level's `roomRates`
(design/backoffice-components.md A2: one edit state across levels, one Save). What it pins:

- `boundStatePath` is the host-state key prefix the dialog edits: the nested action's path plus the
  bound field, dots as dashes — `prices-roomRates`;
- the server appends the dialog's footer: Cancel (`bound-cancel`) and the primary Apply
  (`bound-apply`). Renderers handle both on the client: Apply writes the dialog's state into the
  host's under that prefix (`prices-roomRates-doubleRoom`…), marks the host dirty and closes; Cancel
  closes. Nothing is persisted until the host's own Save.

Fixture `W1Hotel` (see lazy-tab).
