# foldout-detail

**Pins (the content load of an editable view's view page, `/view`):** `@FoldoutDetail(overview,
folded)` on the record class (.NET `[FoldoutDetail(Overview = …, Folded = …)]`, Python
`@foldout_detail(overview=[…], folded=[…])`) — the record shown read-only is drawn as a
`FoldoutLayout`: an overview made of the sections it names (each a property list, headed by its
title when there are several) plus one foldout panel per remaining section that has something to
show. Empty fields (null, blank) are left out, and so are the sections they leave empty
(`Payments`). A panel's width is its section's `panelWidth` (`Tracking` = WIDE → 44rem) or follows
its content (up to four short fields → narrow 20rem, more → medium 28rem); a section named in
`folded` starts closed. Editing keeps the regular form.

Like `editable-view`, Java's first load is a MultiView mediator, so the case pins the content load
and leaves the mediator protocol (`actions`, routing state, the component's route) out on every side.
