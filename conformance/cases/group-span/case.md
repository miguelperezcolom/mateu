# group-span

**Pins (wave 1 §2, decision D-2, 3.0.23):** parent-span grouping. `@GroupBy(display = SPAN, columns =
{"orderRef", "customer"})` keeps `groupBy` as before and adds `"groupDisplay": "span"` and the
parent's columns `"groupColumns"` (the group column alone when none are declared). The rows arrive
flat, one per child item; which cells a renderer leaves blank is pinned by
`conformance/client/group-span.json`. A `@GroupBy` without `display` keeps today's wire (no
`groupDisplay`, no `groupColumns`).
