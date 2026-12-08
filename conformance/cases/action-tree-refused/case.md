# action-tree-refused

**Pins:** the SERVER re-check of `enabledWhen` (D-B2). The `action-tree` fixture's `invoice` action is
sent with `componentState.status = "CLOSED"`: its button's `enabledWhen` (`state.status == 'OPEN'`) is
false, so the server refuses it with the button's `disabledReason` as a user-facing error and never
runs the method (no "invoice" message).
