// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import '@vaadin/list-box'
import '@vaadin/item'
import { scrollWithin } from './listBoxScroll'

/**
 * A list box that starts with a value used to scroll the whole page down to it (Vaadin's
 * `_scrollToItem` calls `scrollIntoView`, which scrolls every ancestor). The selected item is now
 * brought into view inside the list box only; keyboard focus still uses Vaadin's own scroll.
 */
const box = (top: number, height: number) => ({ top, bottom: top + height, height } as DOMRect)

describe('the list box keeps its scroll to itself', () => {
    afterEach(() => { document.body.innerHTML = ''; delete (HTMLElement.prototype as any).scrollIntoView })

    it('a pre-selected item does not scroll the page (no scrollIntoView)', async () => {
        const spy = vi.fn()
        ;(HTMLElement.prototype as any).scrollIntoView = spy
        document.body.innerHTML = `<vaadin-list-box selected="2"><vaadin-item>A</vaadin-item><vaadin-item>B</vaadin-item><vaadin-item>C</vaadin-item></vaadin-list-box>`
        const list = document.querySelector('vaadin-list-box') as any
        await list.updateComplete
        await new Promise(r => setTimeout(r, 0))
        expect(list.items[2].selected).toBe(true)
        expect(spy).not.toHaveBeenCalled()
    })

    it('a pre-selected value of a multi-select list box does not scroll the page either', async () => {
        const spy = vi.fn()
        ;(HTMLElement.prototype as any).scrollIntoView = spy
        document.body.innerHTML = `<vaadin-list-box multiple><vaadin-item>A</vaadin-item><vaadin-item>B</vaadin-item></vaadin-list-box>`
        const list = document.querySelector('vaadin-list-box') as any
        list.selectedValues = [1]
        await list.updateComplete
        await new Promise(r => setTimeout(r, 0))
        expect(spy).not.toHaveBeenCalled()
    })

    it('moving the focus with the keyboard still brings the item into view the Vaadin way', async () => {
        const spy = vi.fn()
        ;(HTMLElement.prototype as any).scrollIntoView = spy
        document.body.innerHTML = `<vaadin-list-box><vaadin-item>A</vaadin-item><vaadin-item>B</vaadin-item></vaadin-list-box>`
        const list = document.querySelector('vaadin-list-box') as any
        await list.updateComplete
        await new Promise(r => setTimeout(r, 0))
        list._focus(1)
        expect(spy).toHaveBeenCalledTimes(1)
    })

    it('scrollWithin moves only the list\'s own scroller, up or down, and not when the item is visible', () => {
        const scroller = { scrollTop: 100, getBoundingClientRect: () => box(0, 200) } as unknown as HTMLElement
        const item = (top: number) => ({ getBoundingClientRect: () => box(top, 40) }) as unknown as HTMLElement
        scrollWithin(scroller, item(250))
        expect(scroller.scrollTop).toBe(190)
        scrollWithin(scroller, item(-30))
        expect(scroller.scrollTop).toBe(160)
        scrollWithin(scroller, item(50))
        expect(scroller.scrollTop).toBe(160)
    })
})
