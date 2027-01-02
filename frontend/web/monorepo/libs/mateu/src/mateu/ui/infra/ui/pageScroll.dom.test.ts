// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { leavePage, resetPageScrollForTests, returnToPage } from './pageScroll'

/** jsdom lays nothing out: an element that scrolls, with room for `height`. */
const scroller = (height: number) => {
    const el = document.createElement('div')
    let top = 0
    Object.defineProperty(el, 'scrollTop', { get: () => top, set: (v: number) => { top = v } })
    Object.defineProperty(el, 'scrollHeight', { get: () => height })
    Object.defineProperty(el, 'clientHeight', { get: () => 100 })
    return el
}

const shell = () => {
    const host = document.createElement('div')
    const root = host.attachShadow({ mode: 'open' })
    const main = scroller(3000)
    const menu = scroller(3000)
    const content = document.createElement('div')
    content.setAttribute('data-content-view', '')
    main.appendChild(content)
    root.append(menu, main)
    document.body.appendChild(host)
    return { host, main, menu }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; resetPageScrollForTests() })

describe('where a page is scrolled after a navigation', () => {
    it('a page opened by navigation starts at the top; the menu keeps its place', () => {
        const { host, main, menu } = shell()
        main.scrollTop = 1495
        menu.scrollTop = 40
        leavePage(host, '/home')
        expect(main.scrollTop).toBe(0)
        expect(menu.scrollTop).toBe(40)
    })

    it('Back returns to where it was left', () => {
        const { host, main } = shell()
        main.scrollTop = 1495
        leavePage(host, '/home')
        returnToPage(host, '/home', '/hotels/1')
        vi.advanceTimersByTime(200)
        expect(main.scrollTop).toBe(1495)
    })

    it('Back lets the user move first', () => {
        const { host, main } = shell()
        main.scrollTop = 1495
        leavePage(host, '/home')
        returnToPage(host, '/home')
        window.dispatchEvent(new Event('wheel'))
        vi.advanceTimersByTime(200)
        expect(main.scrollTop).toBe(0)
    })
})

describe('the way back in a renderer that rebuilds its content region', () => {
    it('asks for the host on every try, and fills the box that really scrolls', async () => {
        vi.useFakeTimers()
        resetPageScrollForTests()
        const box = (scrolls: boolean) => {
            const el = document.createElement('div')
            let top = 0
            Object.defineProperty(el, 'scrollHeight', { value: 2000 })
            Object.defineProperty(el, 'clientHeight', { value: 500 })
            Object.defineProperty(el, 'scrollTop', { get: () => top, set: v => { if (scrolls) top = v } })
            return el
        }
        const first = box(true)
        document.body.appendChild(first)
        first.scrollTop = 900
        leavePage(first, '/a')
        // the host found now is another element, inside a box that is tall but does not scroll
        const outer = box(true), tall = box(false), host = document.createElement('div')
        outer.appendChild(tall)
        tall.appendChild(host)
        document.body.appendChild(outer)
        returnToPage(() => host, '/a')
        await vi.advanceTimersByTimeAsync(2000)
        expect(outer.scrollTop).toBe(900)
        vi.useRealTimers()
        document.body.replaceChildren()
    })
})
