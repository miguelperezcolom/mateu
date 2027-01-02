// The phone breakpoint of JET's drawer layout. Below it, oj-drawer-layout (and so Spectra's
// oj-sp-data-management-page) stops docking a drawer beside the content and turns it into a
// FULL-SCREEN overlay in its z-order container. Two consequences on a DataManagement page:
//   - a bottom panel open on load covers the listing on a phone (the page looks empty);
//   - a panel still open when the window grows past the breakpoint is reflowed IN the z-order
//     container (body level, normal flow) instead of back in the page — a band as tall as the
//     panel pushes the whole shell down (measured: 438 px on /loans, 390 → 1600 px).
// So the shell keeps the docked panels (end and bottom) closed while the viewport is narrow
// (mateuNarrow, bound in main-start-page.html) and docks them again once it is wide: closing them
// BEFORE the breakpoint is crossed is what leaves JET nothing to strand. The same flag folds a
// MENU_ON_TOP / TABS shell's menu strip into the hamburger's navigator (shell-page.html).

export const NARROW_VIEWPORT_QUERY = '(max-width: 599px)'

/** Whether a window (default: the global one) is at phone width. false without matchMedia. */
export function isNarrowViewport(win = typeof window !== 'undefined' ? window : undefined) {
  return typeof win?.matchMedia === 'function' && !!win.matchMedia(NARROW_VIEWPORT_QUERY).matches
}

/**
 * Calls `listener(narrow)` now and on every crossing of the breakpoint. Returns the unsubscribe.
 * A window without matchMedia (tests, an old embedder) is wide and never changes.
 */
export function watchNarrowViewport(listener, win = typeof window !== 'undefined' ? window : undefined) {
  const mq = typeof win?.matchMedia === 'function' ? win.matchMedia(NARROW_VIEWPORT_QUERY) : null
  listener(!!mq?.matches)
  if (typeof mq?.addEventListener !== 'function') return () => {}
  const onChange = (e) => listener(!!e.matches)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

/**
 * The same for an embedded component, which is as wide as its host makes it: `listener(narrow)` on
 * every change of ITS width across the phone breakpoint (a hidden element, width 0, says nothing).
 * Returns the unsubscribe.
 */
export function watchNarrowElement(element, listener, Observer = typeof ResizeObserver !== 'undefined' ? ResizeObserver : null) {
  let last = null
  const say = (width) => {
    if (!width) return
    const narrow = width <= 599
    if (narrow === last) return
    last = narrow
    listener(narrow)
  }
  say(element?.getBoundingClientRect?.().width)
  if (!Observer) return () => {}
  const observer = new Observer((entries) => say(entries[entries.length - 1]?.contentRect.width))
  observer.observe(element)
  return () => observer.disconnect()
}

/**
 * Whether the shell's navigator is open when the shell loads, and after every crossing of the
 * breakpoint. Wide: a navigator drawer (HAMBURGER_MENU, MENU_ON_LEFT, RAIL — `chrome.drawer`) is
 * beside the page, open from the start. Narrow: JET turns it into an overlay over the whole page, so it
 * starts closed and the hamburger opens it (like the web renderers' side menu, NARROW_LEFT_MENU); the
 * menu strip a phone folds into it (MENU_ON_TOP / TABS) has no navigator once it is wide.
 */
export function navigatorOpensAt(narrow, drawer) {
  return !narrow && !!drawer
}
