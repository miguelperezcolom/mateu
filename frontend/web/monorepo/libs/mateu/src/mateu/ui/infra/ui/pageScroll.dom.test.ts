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
