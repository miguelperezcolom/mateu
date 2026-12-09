import { CollectionMemory, collectionKeyOf, sessionStorageOrMemory } from '@rn/core/collectionMemory'
import { LevelRecents } from '@rn/core/levelSwitcher'
import { pageScrollerOf } from '../page/PageToc'

/**
 * The React web renderers' collection memory (the React Native core's `CollectionMemory`, over this
 * tab's sessionStorage): what a listing remembers when a row is opened — Back restores its scroll and
 * focuses + highlights the row; the record gets an automatic previous / next.
 */
export const webCollections = new CollectionMemory(sessionStorageOrMemory())

/**
 * A listing's key: the address with its query (search, filters, page, sort — another query is
 * another collection) for the screen's own listing; an embedded one (island, overlay) names itself.
 */
export function webCollectionKey(windowless: boolean, scope: string, listingId: string): string {
  return collectionKeyOf(windowless ? scope : window.location.pathname + window.location.search, listingId)
}

/** Where the page scrolls (the shell's scrolling region, else the window) and how far it is now. */
export function scrollOffsetAround(el: HTMLElement | null): number {
  const scroller = pageScrollerOf(el)
  return scroller ? scroller.scrollTop : window.scrollY
}

export function restoreScrollAround(el: HTMLElement | null, offset: number): void {
  const scroller = pageScrollerOf(el)
  if (scroller) scroller.scrollTop = offset
  else window.scrollTo({ top: offset, behavior: 'instant' as ScrollBehavior })
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), [role="option"], [role="treeitem"], li[tabindex]'
const ROW = 'tr, ui5-table-row, [role="row"], li, [role="treeitem"], [role="option"], .mateu-listing-card'

/** The class a returned row is highlighted with (listing.css). */
export const RETURNED_ROW_CLASS = 'mateu-row-returned'

/**
 * The row the user came back from: its opening control (`data-mateu-row-id`), else the row the list
 * marks current — highlighted (its row) and focused (its control), the scroll left where it is.
 */
export function focusReturnedRow(root: HTMLElement | null, id: string): HTMLElement | null {
  if (!root || !id) return null
  const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, '\\$&')
  const marked = root.querySelector<HTMLElement>(`[data-mateu-row-id="${escaped}"]`)
    ?? root.querySelector<HTMLElement>('[aria-current="true"], [aria-current="page"]')
  if (!marked) return null
  const row = marked.closest<HTMLElement>(ROW) ?? marked
  row.classList.add(RETURNED_ROW_CLASS)
  const control = marked.matches(FOCUSABLE) ? marked : marked.querySelector<HTMLElement>(FOCUSABLE) ?? row.closest<HTMLElement>(FOCUSABLE) ?? row
  control.focus({ preventScroll: true })
  return row
}

/**
 * The recent records of each trail level (navigation in depth §7, the level switcher): this tab's
 * sessionStorage, key `mateu-level-recents`, at most 30 level keys — like libs/mateu's.
 */
export const webLevelRecents = new LevelRecents(sessionStorageOrMemory())
