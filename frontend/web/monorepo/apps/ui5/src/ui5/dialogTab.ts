/**
 * A tab that opens a dialog of its entries (a `display: "cards"` group) instead of a page. Fiori's
 * tab draws its arrow only for sub-items of its own, and these entries live in our dialog, so the
 * tab is told to look and be announced as one that opens something. Its click stays a plain
 * `tab-select`; in the overflow list it stays pressable (a tab with sub-items is not).
 */
export function opensDialog(tab: object | null): void {
  if (!tab) return
  const fixed = (name: string, value: unknown) => Object.defineProperty(tab, name, { configurable: true, get: () => value })
  fixed('isSingleClickArea', true)
  fixed('_ariaHasPopup', 'dialog')
  fixed('overflowState', 'Active')
}
