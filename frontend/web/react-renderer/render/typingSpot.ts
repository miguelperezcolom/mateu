/**
 * An answer draws the view again: every input is a new one, and the one the user was typing in is gone with the focus and
 * the caret (what they type next goes nowhere). The same input of the new drawing takes both.
 */
export interface Spot { tag: string; name: string; index: number; count: number; value: string; start: number | null; end: number | null }

const ATTRIBUTES = ['type', 'name', 'aria-label', 'accessible-name']

/** What tells a field from the others in any drawing: what it is and what its label says (ids change with each drawing). */
const nameOf = (e: Element, root: Element): string => {
  const labels = [...root.querySelectorAll('[for]')].filter((l) => e.id && l.getAttribute('for') === e.id)
  const by = (e.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => (id ? document.getElementById(id) : null))
  return [...ATTRIBUTES.map((a) => e.getAttribute(a)), ...labels.concat(by.filter((l) => l !== null)).map((l) => l.textContent?.trim())].join('|')
}

const alikes = (root: Element, tag: string, name: string): Element[] =>
  [...root.getElementsByTagName(tag)].filter((e) => nameOf(e, root) === name)

const inner = (e: Element | null): Element | null => {
  while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement
  return e
}

const WRITES = 'input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]), textarea'

/** Where the user is typing inside `root`, or null when they are not. */
export function typingSpot(root: Element | null): Spot | null {
  const host = document.activeElement
  if (!root || !host || !root.contains(host)) return null
  const input = inner(host)
  if (!input?.matches(WRITES)) return null
  const name = nameOf(host, root)
  const alike = alikes(root, host.tagName, name)
  const { selectionStart, selectionEnd, value } = input as HTMLInputElement
  return { tag: host.tagName, name, index: alike.indexOf(host), count: alike.length, value, start: selectionStart, end: selectionEnd }
}

/** The same input in the new drawing. With more or fewer of that name than before (a row's form opened with a field called the
 *  same), it is the one that says what the user typed; if that doesn't tell, none. */
export function sameSpot(root: Element | null, spot: Spot): HTMLElement | null {
  const alike = root ? alikes(root, spot.tag, spot.name) : []
  if (alike.length === spot.count) return (alike[spot.index] as HTMLElement | undefined) ?? null
  const said = alike.filter((e) => (e as HTMLInputElement).value === spot.value)
  return said.length === 1 ? (said[0] as HTMLElement) : null
}

/** The focus and the caret, back in the same input of the new drawing. */
export function backTo(root: Element | null, spot: Spot, tries = 10): void {
  const host = sameSpot(root, spot)
  const now = document.activeElement
  // the user is somewhere else already
  if (now && now !== document.body && now !== host) return
  if (host && now !== host) host.focus({ preventScroll: true })
  const input = inner(document.activeElement)
  if (host && input?.matches(WRITES) && host.contains(document.activeElement)) {
    // typed in since: the caret is already where the user goes on. A number or a date input has none to set
    try { if (spot.start !== null && (input as HTMLInputElement).value === spot.value) (input as HTMLInputElement).setSelectionRange(spot.start, spot.end) } catch { /* no caret */ }
  } else if (tries > 0) {
    // a web component says its label and draws its input a moment later
    requestAnimationFrame(() => backTo(root, spot, tries - 1))
  }
}
