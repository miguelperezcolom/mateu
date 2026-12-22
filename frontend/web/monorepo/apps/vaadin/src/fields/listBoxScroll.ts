import { ListBox } from '@vaadin/list-box'

/**
 * `vaadin-list-box` brings its selected item into view whenever its items, `selected` or
 * `selectedValues` change (ListMixin `_enhanceItems`, MultiSelectListMixin `_enhanceMultipleItems`
 * → `_scrollToItem` → `item.scrollIntoView()`). `scrollIntoView` scrolls every scrollable
 * ancestor, not only the list box: a form whose list box starts with a value opened scrolled down
 * to it. Here that scroll stays inside the list box's own scroller; when the user moves the focus
 * with the keyboard (`_focus`), the item is still brought into view the way Vaadin does it.
 */
type Scrolling = {
    _getItems(): HTMLElement[]
    _scrollerElement: HTMLElement
    _focus(idx: number, options?: FocusOptions): void
    _scrollToItem(idx: number): void
    __mateuFocusing?: boolean
}

/** Scrolls `scroller` (and nothing else) so that `item` is visible in it. */
export function scrollWithin(scroller: HTMLElement, item: HTMLElement): void {
    const s = scroller.getBoundingClientRect()
    const r = item.getBoundingClientRect()
    if (r.top < s.top) scroller.scrollTop -= s.top - r.top
    else if (r.bottom > s.bottom) scroller.scrollTop += r.bottom - s.bottom
}

const proto = ListBox.prototype as unknown as Scrolling
if (!(proto as { __mateuScrollContained?: boolean }).__mateuScrollContained) {
    ;(proto as { __mateuScrollContained?: boolean }).__mateuScrollContained = true
    const focus = proto._focus
    const scrollToItem = proto._scrollToItem
    proto._focus = function (this: Scrolling, idx: number, options?: FocusOptions) {
        this.__mateuFocusing = true
        try {
            focus.call(this, idx, options)
        } finally {
            this.__mateuFocusing = false
        }
    }
    proto._scrollToItem = function (this: Scrolling, idx: number) {
        if (this.__mateuFocusing) return scrollToItem.call(this, idx)
        const item = this._getItems()[idx]
        if (item && this._scrollerElement) scrollWithin(this._scrollerElement, item)
    }
}
