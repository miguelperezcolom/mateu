# Open in a new tab / window — desktop renderer (IntelliJ plugin)

Status: **design + stub.** The gesture rule exists (`ui/NewTabGesture.kt`, replayed over
`conformance/client/new-tab-gestures.json` by `NewTabGestureConformanceTest`). Nothing calls it yet.

## What the web renderers do

Every navigation is a real `<a href>`: Ctrl/⌘-click, a middle click and the browser's "Open link in new
tab" open the destination elsewhere, and a plain click stays in the app. When a server action answers
with a `NavigateTo`, the modifier of the click that started it travels with the request, and the
answer opens a new tab instead of replacing the page (doc `ux-patterns/open-in-new-tab`).

## The desktop equivalent

The plugin already gives each view its own editor tab (`MateuViewManager`, `session.openViewHandler`)
and re-focuses the tab of a menu entry that is already open (`focusByKey`). So the gesture maps to:

| Gesture | Web | Desktop |
|---|---|---|
| plain click | in place | in place (today's behaviour) |
| Ctrl/⌘-click, middle click | new browser tab | a **new editor tab**, opened without focusing it (a background tab, like a browser) and without reusing the `focusByKey` tab |
| Shift + Ctrl/⌘-click | new tab (browser decides) | a **detached window** (`FileEditorManagerEx.openFileInNewWindow`) |
| context menu | "Open link in new tab" | add "Open in New Tab" / "Open in New Window" to the popup of menu entries and rows |

## Wiring (follow-up)

1. `AppContext.openRoute(href, newTab = false)`: with `newTab`, always go through
   `session.openViewHandler` with a fresh key, so the current view is untouched (also on a hosted
   listing, where `detailOpener` already opens a detail tab).
2. A request-scoped flag, like the web `withNewTabIntent`: `runAction` records
   `NewTabGesture.wantsNewTab(lastMouseEvent)` when it sends the request, and `handleCommand`'s
   `NavigateTo` passes it to `openRoute`. Background/silent requests never carry it.
3. Menu entries (`AppShellRender` side nav, top menu, tiles), listing rows (`CrudRenderer` row mouse
   listener; the record route is the same `route + "/" + id` rule as `recordLink.ts`), breadcrumbs and
   peer arrows read `NewTabGesture.wantsNewTab(e)` in their mouse listeners and call
   `openRoute(href, newTab = true)`.
4. The dirty guard does not apply: the current view stays open.

## Why a stub

The wiring crosses ~6 Swing renderers plus the session/view manager, and every piece needs its own
UI test in the plugin harness. It is a separate change; the shared rule is fixed now so the desktop
answers the same corpus as the web renderers.
