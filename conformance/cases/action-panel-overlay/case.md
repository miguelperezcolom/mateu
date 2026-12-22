# action-panel-overlay

Pins an action answered with an `ActionPanel` (`request.json`: `actionId: actions`) — the pattern
behind a listing row's "Actions…": the panel is built only when it is asked for, and it opens at
once over the page. The answer is a single `Add` fragment (an overlay stacks on the page instead
of replacing it) carrying an `ActionPanel` with `overlay: true` (no trigger: the renderer opens the
layer at once and closing it removes it), its categories in order, the server-filled default
(`maxPerCategory: 10`) and a `count` that implies `populated`. No commands, no messages.

Answered by a ROW action (`action-on-row-<method>` with a `_clickedRow`), the servers also bind
each item to that row (`action-on-row-<actionId>` with the row as `_clickedRow`). Per-row actions
(`ColumnAction` in row data) exist in Java only, so that binding is pinned by each server's own
tests (Java `RowActionPanelSyncTest`, .NET `ActionPanelTests`, Python `test_action_panel.py`,
TypeScript `actionPanelOverlay.test.ts`), not here.
