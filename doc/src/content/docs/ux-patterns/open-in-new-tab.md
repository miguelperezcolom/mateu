---
title: Open in a New Tab
description: Every navigation in a Mateu app is a real link — Ctrl/⌘-click, a middle click or "Open link in new tab" opens it in a new browser tab, while a plain click stays in the app.
---

**Status:** ✅ Implemented (Vaadin, Aura, Redwood, Primer, SLDS, UI5) · desktop: planned · React Native: not applicable

## Intent

Back-office users work in several windows at once: a listing in one tab, three records opened from it
in others, a report on the side. A single-page app that draws its navigation as buttons breaks that —
Ctrl-click does nothing and the context menu has no "Open link in new tab".

In Mateu every navigation is drawn as a **real link with the URL it goes to**. The browser does what
it always does with links; the app only takes over the plain left click, so it stays fast and keeps
its state. There is nothing to declare.

## What opens in a new tab

| Element | Ctrl/⌘-click · middle click · "Open link in new tab" |
|---|---|
| Menu entries — side nav, top menu bar and its dropdowns, tabs, rail, hamburger menu, tiles, card menus | ✅ a link to the entry's route |
| Menus inside a page (menu bars, context menus) whose option has a route | ✅ |
| Listing rows that open a record (`rowRoute`, or the CRUD's `view`) | ✅ the row's first cell is a link to the record; Ctrl/⌘-click or a middle click anywhere on the row opens it too |
| Breadcrumbs and the page's back link | ✅ |
| Link columns, links and breadcrumb components, links in chat answers, the directory page, Not Found's "go back" | ✅ (these were already links) |
| Previous / next record arrows with a declared route | ✅ |
| Buttons with a route (toolbar, header, content) | ✅ Ctrl/⌘-click and middle click (they are buttons, so no context-menu entry) |
| Buttons that run a server action | Ctrl/⌘-click: ✅ **if the server answers by navigating** (`NavigateTo`) the destination opens in a new tab; anything else the action does happens as usual. A middle click does nothing on them — it never runs an action by accident |

A plain click, Shift-click, Alt-click and right click behave as before.

### Rows

The row stays a row: clicking it, selecting it with its checkbox and moving through the listing with
the keyboard work as before. What changes is that its identifier cell is now a link (an `<a>` with the
record's URL), so the row can be opened in a new tab from the context menu too.

A CRUD row's link is the URL its `view` lands on (`<listing route>/<id>`). It is left out when that
URL cannot be known on the client: a CRUD that edits in a drawer, a listing embedded in another page,
a row with no id. There, Ctrl/⌘-click still runs the `view` action, and the new tab opens if the
server answers with a navigation.

## How it works

- **Links.** The `href` is the same URL the app pushes to the address bar on a plain click — mount
  path, base URL and path prefix included — so a new tab opens exactly the page a plain click shows.
- **The plain click** is the only one the app intercepts (`preventDefault` + in-app navigation). Any
  modifier, a middle click, or a click something else already handled is left to the browser.
- **Actions.** The renderer remembers whether the click that started an action had Ctrl/⌘ (or was a
  middle click on a routed button) and sends that with the request. When the answer contains a
  `NavigateTo`, the destination is opened with `window.open(url, '_blank', 'noopener')` and the current
  page stays as it is — unsaved changes included. Only `http(s)` URLs are opened.
- **One rule for every renderer.** Which click does what is fixed by a shared conformance corpus
  (`conformance/client/new-tab-gestures.json`) that each renderer replays in its own test suite.

## Accessibility

Links keep their visible label as their accessible name, menus keep their roles (`menuitem`, `tab`),
and no link contains another interactive element. Keyboard users get the browser's own link behaviour
(Enter follows the link in the app).

## Per renderer

- **Vaadin, Aura, Redwood, Primer, SLDS, UI5:** as above.
- **UI5 kit components that cannot hold a link** (tab containers, card headers, menu items, ShellBar
  logo) open in a new tab on Ctrl/⌘-click, without a middle click or a context-menu entry.
- **Desktop (IntelliJ plugin):** planned — the same gestures will open a new editor tab, or a detached
  window with Shift. The gesture rule is already shared; the wiring is not done yet.
- **React Native:** not applicable. A phone app has no tabs or windows; long-press is already used for
  tooltips and "back to start".

## Not yet

- The command palette's results, the record switcher (a select) and the section headings of the
  sectioned hamburger menu are not links.
- Kanban cards and route buttons open in a new tab on Ctrl/⌘-click but are not links.
- In-app workspace tabs (several records open inside one browser tab) are a separate, later feature.
