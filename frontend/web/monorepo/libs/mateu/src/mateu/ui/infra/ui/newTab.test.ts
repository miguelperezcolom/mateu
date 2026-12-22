// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
    followAppLink, installNewTabTracker, middleClickAsClick, navigationWantsNewTab, NEW_TAB_WINDOW_MS,
    newTabIntentOfInput, noteClickForTest, openInNewTab, resetNewTabIntent, withNewTabIntent,
} from './newTab'

afterEach(() => resetNewTabIntent())

describe('followAppLink', () => {
    it('a plain click is the app\'s: default prevented, navigated in place', () => {
        const navigate = vi.fn()
        const preventDefault = vi.fn()
        expect(followAppLink({ button: 0, preventDefault }, navigate)).toBe(true)
        expect(preventDefault).toHaveBeenCalled()
        expect(navigate).toHaveBeenCalled()
    })
    it.each([
        ['Ctrl', { ctrlKey: true }], ['⌘', { metaKey: true }], ['Shift', { shiftKey: true }],
        ['Alt', { altKey: true }], ['middle', { button: 1 }],
    ])('a %s click is left to the browser', (_n, mods) => {
        const navigate = vi.fn()
        const preventDefault = vi.fn()
        expect(followAppLink({ button: 0, ...mods, preventDefault }, navigate)).toBe(false)
        expect(preventDefault).not.toHaveBeenCalled()
        expect(navigate).not.toHaveBeenCalled()
    })
})

describe('openInNewTab', () => {
    it('opens with noopener', () => {
        const open = vi.fn()
        expect(openInNewTab('/orders/3', { open })).toBe(true)
        expect(open).toHaveBeenCalledWith('/orders/3', '_blank', 'noopener')
    })
    it.each(['javascript:alert(1)', 'data:text/html,x', '  ', ''])('refuses %j', (href) => {
        const open = vi.fn()
        expect(openInNewTab(href, { open })).toBe(false)
        expect(open).not.toHaveBeenCalled()
    })
    it('opens an absolute http(s) URL', () => {
        const open = vi.fn()
        expect(openInNewTab('https://example.com/x', { open })).toBe(true)
    })
})

describe('the intent of the last click', () => {
    it('a new-tab click counts within the window only', () => {
        expect(newTabIntentOfInput(100, { newTab: true, at: 100 })).toBe(true)
        expect(newTabIntentOfInput(100 + NEW_TAB_WINDOW_MS, { newTab: true, at: 100 })).toBe(true)
        expect(newTabIntentOfInput(101 + NEW_TAB_WINDOW_MS, { newTab: true, at: 100 })).toBe(false)
        expect(newTabIntentOfInput(100, { newTab: false, at: 100 })).toBe(false)
        expect(newTabIntentOfInput(99, { newTab: true, at: 100 })).toBe(false)
        expect(newTabIntentOfInput(100, undefined)).toBe(false)
    })

    it('the tracker notes Ctrl-clicks and middle clicks; a key press forgets them', () => {
        installNewTabTracker(document)
        document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))
        expect(navigationWantsNewTab()).toBe(true)
        document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }))
        expect(navigationWantsNewTab()).toBe(false)
        document.body.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 1 }))
        expect(navigationWantsNewTab()).toBe(true)
        document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        expect(navigationWantsNewTab()).toBe(false)
    })

    it('an answer applied in scope follows its request, not the last click', () => {
        noteClickForTest(true)
        expect(withNewTabIntent(false, () => navigationWantsNewTab())).toBe(false)
        noteClickForTest(false)
        expect(withNewTabIntent(true, () => navigationWantsNewTab())).toBe(true)
        expect(navigationWantsNewTab()).toBe(false)
    })

    it('a middle click on a control runs its click with the new-tab intent', () => {
        installNewTabTracker(document)
        const button = document.createElement('button')
        document.body.appendChild(button)
        let seen: boolean | undefined
        button.addEventListener('click', () => { seen = navigationWantsNewTab() })
        button.addEventListener('auxclick', middleClickAsClick as EventListener)
        button.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 1, cancelable: true }))
        expect(seen).toBe(true)
        button.remove()
    })

    it('a middle click on a disabled control does nothing', () => {
        const button = document.createElement('button')
        button.disabled = true
        const click = vi.fn()
        button.addEventListener('click', click)
        button.addEventListener('auxclick', middleClickAsClick as EventListener)
        button.dispatchEvent(new MouseEvent('auxclick', { button: 1 }))
        expect(click).not.toHaveBeenCalled()
    })
})
