// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { announceBusy, anyPending, clearPending, markPending, setBusySpinner, visibleLabelOf } from './pendingIndicator.ts'
import { installAnnouncer, resetAnnouncer } from '../a11y/announcer.ts'

afterEach(() => { document.body.innerHTML = '' })

describe('anyPending', () => {
    it('is true while a pressed control shows its busy state, false once it is cleared', () => {
        const button = document.body.appendChild(document.createElement('button'))
        expect(anyPending()).toBe(false)
        markPending(button)
        expect(anyPending()).toBe(true)
        clearPending(button)
        expect(anyPending()).toBe(false)
    })

    it('forgets a control that left the page without being cleared, as when the screen is navigated away', () => {
        const button = document.body.appendChild(document.createElement('button'))
        markPending(button)
        button.remove()
        expect(anyPending()).toBe(false)
    })
})

describe('the busy button', () => {
    const overlayOf = (el: Element) => el.querySelector(':scope > .mateu-busy') as HTMLElement | null

    afterEach(() => { setBusySpinner(); resetAnnouncer() })

    it('puts a spinner and the busy label INSIDE the control, and takes them out again', () => {
        const button = document.body.appendChild(document.createElement('button'))
        button.textContent = 'Save'
        markPending(button, { busyLabel: 'Saving…' })
        const overlay = overlayOf(button)!
        expect(overlay).not.toBeNull()
        expect(overlay.getAttribute('aria-hidden')).toBe('true')
        expect(overlay.querySelector('.mateu-busy-spinner')).not.toBeNull()
        expect(overlay.querySelector('.mateu-busy-label')!.textContent).toBe('Saving…')
        expect(button.hasAttribute('data-mateu-busy')).toBe(true)
        expect(button.getAttribute('aria-busy')).toBe('true')
        // the control's own content is untouched (its width and accessible name with it)
        expect(button.firstChild!.textContent).toBe('Save')
        clearPending(button)
        expect(overlayOf(button)).toBeNull()
        expect(button.hasAttribute('data-mateu-busy')).toBe(false)
        expect(button.textContent).toBe('Save')
    })

    it('without a busy label shows its own label beside the spinner', () => {
        const button = document.body.appendChild(document.createElement('vaadin-button'))
        button.innerHTML = '<!--?lit$123$--><vaadin-icon slot="prefix"></vaadin-icon> Publish  now <!--?lit$123$-->'
        markPending(button)
        expect(overlayOf(button)!.querySelector('.mateu-busy-label')!.textContent).toBe('Publish now')
    })

    it('its own label that does not fit beside the spinner gives way to the spinner alone; a busy label is kept', () => {
        const widths = (el: Element, scroll: number, client: number) => {
            Object.defineProperty(el, 'scrollWidth', { configurable: true, get: () => scroll })
            Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => client })
        }
        const proto = HTMLElement.prototype
        const scroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')
        const client = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')
        widths(proto, 60, 40)
        try {
            const tight = document.body.appendChild(document.createElement('button'))
            tight.textContent = 'Publish'
            markPending(tight)
            expect(overlayOf(tight)!.querySelector('.mateu-busy-label')).toBeNull()
            expect(overlayOf(tight)!.querySelector('.mateu-busy-spinner')).not.toBeNull()
            const labelled = document.body.appendChild(document.createElement('button'))
            labelled.textContent = 'Save'
            markPending(labelled, { busyLabel: 'Saving…' })
            expect(overlayOf(labelled)!.querySelector('.mateu-busy-label')!.textContent).toBe('Saving…')
        } finally {
            delete (proto as unknown as Record<string, unknown>).scrollWidth
            delete (proto as unknown as Record<string, unknown>).clientWidth
            if (scroll) Object.defineProperty(Element.prototype, 'scrollWidth', scroll)
            if (client) Object.defineProperty(Element.prototype, 'clientWidth', client)
        }
    })

    it('an icon-only control shows the spinner alone', () => {
        const button = document.body.appendChild(document.createElement('button'))
        button.innerHTML = '<svg aria-hidden="true"></svg>'
        button.setAttribute('aria-label', 'Refresh')
        markPending(button, { busyLabel: 'Refreshing…' })
        expect(overlayOf(button)!.querySelector('.mateu-busy-spinner')).not.toBeNull()
        expect(overlayOf(button)!.querySelector('.mateu-busy-label')).toBeNull()
    })

    it('reads a design-system label attribute', () => {
        const button = document.body.appendChild(document.createElement('div'))
        button.setAttribute('role', 'button')
        button.setAttribute('label', 'Send')
        expect(visibleLabelOf(button)).toBe('Send')
        markPending(button)
        expect(overlayOf(button)!.textContent).toBe('Send')
        // the overlay is not part of what the control says
        expect(visibleLabelOf(button)).toBe('Send')
    })

    it('gives a static control a positioned box for the overlay and puts the old position back', () => {
        const button = document.body.appendChild(document.createElement('button'))
        button.textContent = 'Go'
        markPending(button)
        expect(button.style.position).toBe('relative')
        clearPending(button)
        expect(button.style.position).toBe('')
        const placed = document.body.appendChild(document.createElement('button'))
        placed.style.position = 'absolute'
        markPending(placed)
        expect(placed.style.position).toBe('absolute')
        clearPending(placed)
        expect(placed.style.position).toBe('absolute')
    })

    it('keeps the overlay in the colour the label had', () => {
        const button = document.body.appendChild(document.createElement('button'))
        button.style.color = 'rgb(1, 2, 3)'
        button.textContent = 'Go'
        markPending(button)
        expect(overlayOf(button)!.style.color).toBe('rgb(1, 2, 3)')
    })

    it('a link, a menu item or an input keeps the pulse: it gets no overlay', () => {
        for (const html of ['<a href="#">x</a>', '<div role="menuitem">x</div>', '<input type="submit" value="x">']) {
            const host = document.body.appendChild(document.createElement('div'))
            host.innerHTML = html
            const control = host.firstElementChild!
            markPending(control, { busyLabel: 'Working…' })
            expect(control.hasAttribute('data-mateu-pending')).toBe(true)
            expect(control.hasAttribute('data-mateu-busy')).toBe(false)
            expect(control.querySelector('.mateu-busy')).toBeNull()
        }
    })

    it('marking twice draws one overlay (a refused repeat press does not disturb it)', () => {
        const button = document.body.appendChild(document.createElement('button'))
        button.textContent = 'Save'
        markPending(button, { busyLabel: 'Saving…' })
        markPending(button, { busyLabel: 'Saving…' })
        expect(button.querySelectorAll('.mateu-busy').length).toBe(1)
    })

    it('clears a control that already left the page (navigated away mid-run) without an error', () => {
        const button = document.body.appendChild(document.createElement('button'))
        button.textContent = 'Save'
        markPending(button, { busyLabel: 'Saving…' })
        button.remove()
        expect(() => clearPending(button)).not.toThrow()
        expect(button.querySelector('.mateu-busy')).toBeNull()
        expect(anyPending()).toBe(false)
    })

    it('draws the design system\'s own spinner when the renderer gives one', () => {
        setBusySpinner(() => {
            const el = document.createElement('ds-spinner')
            el.setAttribute('size', 's')
            return el
        })
        const button = document.body.appendChild(document.createElement('button'))
        button.textContent = 'Save'
        markPending(button)
        expect(overlayOf(button)!.querySelector('ds-spinner')).not.toBeNull()
        expect(overlayOf(button)!.querySelector('.mateu-busy-spinner')).toBeNull()
    })

    it('styles it in the control\'s own root, with a still spinner for reduced motion', () => {
        const host = document.body.appendChild(document.createElement('div'))
        const root = host.attachShadow({ mode: 'open' })
        const button = root.appendChild(document.createElement('button'))
        button.textContent = 'Save'
        markPending(button)
        const css = [
            ...Array.from((root as unknown as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets ?? [])
                .flatMap(sheet => Array.from(sheet.cssRules).map(rule => rule.cssText)),
            ...Array.from(root.querySelectorAll('style')).map(style => style.textContent ?? ''),
        ].join('\n')
        expect(css).toContain('mateu-busy-spinner')
        expect(css).toContain('prefers-reduced-motion')
    })

    it('announces the busy label once, politely, and nothing without one', () => {
        installAnnouncer()
        const region = () => document.querySelector('[data-mateu-live-region="polite"]')!
        announceBusy({ busyLabel: '  Saving…  ' }, document.createElement('button'))
        expect(region().textContent).toBe('Saving…')
        region().textContent = ''
        announceBusy({}, document.createElement('button'))
        announceBusy(undefined, undefined)
        announceBusy({ busyLabel: 'Saving…', background: true }, document.createElement('button'))
        expect(region().textContent).toBe('')
        // a run with no pressed control (a shortcut) is announced too
        announceBusy({ busyLabel: 'Saving…' }, undefined)
        expect(region().textContent).toBe('Saving…')
    })
})
