# lazy-tab

A record whose Allotment tab is declared `@Tab(load = ON_OPEN)` (design/backoffice-components.md
A5). What it pins:

- the tab carries `lazy: true` on the wire, the eager Prices tab does not — renderers draw a lazy
  tab's panel only once it is shown;
- the tab's nested level (`allotment`, a form of its own) is NOT drawn with the page: it is an
  island (a MEDIATOR shell) whose route is `/_level/W1Hotel/allotment?_embeddedMediator=1&_lazy=1&_level=1&_hostSave=allotment`,
  loaded when shown, starting from the level's current values (`initialData`), and taking part in
  the host's save under the key `allotment` (the client posts its state as `_islands.allotment`).

Fixture `W1Hotel` › `W1Prices` (a field, a nested `W1RoomRates`, `@Toolbar editRates`) and
`W1Allotment` (one field), bound to `/conformance/w1/hotel/:id`.
