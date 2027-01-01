// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// vaadin-notification renders into an overlay jsdom cannot lay out; a stand-in records what the
// adapter asks of it (the subject here is the adapter, not Vaadin's overlay).
const shown: { text: string, options: Record<string, unknown> }[] = []
vi.mock('@vaadin/notification', () => {
    class Notification extends HTMLElement {
        position = ''
        duration = 0
        opened = false
        renderer: ((root: HTMLElement) => void) | undefined
        static show(text: string, options: Record<string, unknown>) { shown.push({ text, options }) }
    }
    if (!customElements.get('fake-vaadin-notification')) customElements.define('fake-vaadin-notification', Notification)
    return { Notification }
})
const announce = vi.fn()
vi.mock('@infra/a11y/announcer.ts', () => ({ announce: (...a: unknown[]) => announce(...a) }))

import { positionOf, themeOf, vaadinNotifier } from './VaadinNotifier'

/**
 * The Vaadin toast adapter. vaadin-notification's overlay is NOT a live region, so the adapter
 * announces every toast itself (errors assertively); a toast with a Retry/Undo control is drawn by
 * hand so the control works and dismisses the toast.
 */
describe('vaadinNotifier', () => {
    beforeEach(() => { shown.length = 0; announce.mockReset() })
    afterEach(() => { document.body.innerHTML = '' })

    it('goes on top on a phone, where the bottom is over the last buttons of the page', () => {
        expect([positionOf(undefined), positionOf('bottomStart'), positionOf('middle')]).toEqual(['bottom-end', 'bottom-start', 'middle'])
        vi.stubGlobal('matchMedia', () => ({ matches: true }))
        expect([positionOf(undefined), positionOf('bottomStart'), positionOf('middle')]).toEqual(['top-stretch', 'top-stretch', 'middle'])
        vi.unstubAllGlobals()
    })

    it('announces an error assertively and anything else politely', () => {
        vaadinNotifier.show({ text: 'Save failed', variant: 'error' } as never, document.body)
        vaadinNotifier.show({ text: 'Saved', variant: 'success' } as never, document.body)
        expect(announce.mock.calls).toEqual([
            ['Save failed', { politeness: 'assertive' }],
            ['Saved', { politeness: 'polite' }],
        ])
    })

    const drawn = () => {
        const n = document.body.querySelector('fake-vaadin-notification') as HTMLElement & {
            renderer: (root: HTMLElement) => void, opened: boolean, duration: number, position: string }
        const root = document.createElement('div')
        n.renderer(root)
        return { n, root }
    }

    it('a plain toast is drawn by hand with the mapped position and theme, on our own clock', () => {
        vi.useFakeTimers()
        try {
            vaadinNotifier.show({ text: 'Hi', variant: 'success', position: 'topCenter', duration: 3000 } as never, document.body)
            const { n, root } = drawn()
            expect(shown).toEqual([])
            expect(n.position).toBe('top-center')
            expect(n.getAttribute('theme')).toBe('success')
            // vaadin-notification's clock cannot pause: it never closes the toast itself
            expect(n.duration).toBe(0)
            expect(root.textContent).toContain('Hi')
            vi.advanceTimersByTime(2999)
            expect(n.opened).toBe(true)
            vi.advanceTimersByTime(1)
            expect(n.opened).toBe(false)
        } finally { vi.useRealTimers() }
    })

    it('an info toast takes the accent theme (Lumo has no info theme)', () => {
        vaadinNotifier.show({ text: 'FYI', variant: 'info' } as never, document.body)
        expect(drawn().n.getAttribute('theme')).toBe('primary')
        expect(themeOf('success')).toBe('success')
        expect(themeOf(undefined)).toBeUndefined()
    })

    it('the toast does not close while hovered or focused (WCAG 2.2.1)', () => {
        vi.useFakeTimers()
        try {
            vaadinNotifier.show({ text: 'Deleted', undoActionId: 'restore' } as never, document.body)
            const { n, root } = drawn()
            vi.advanceTimersByTime(5000)
            root.dispatchEvent(new Event('mouseenter'))
            vi.advanceTimersByTime(60000)
            expect(n.opened).toBe(true)
            root.querySelector('button')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
            root.dispatchEvent(new Event('mouseleave'))
            vi.advanceTimersByTime(60000)
            expect(n.opened).toBe(true)
            root.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
            vi.advanceTimersByTime(4999)
            expect(n.opened).toBe(true)
            vi.advanceTimersByTime(1)
            expect(n.opened).toBe(false)
        } finally { vi.useRealTimers() }
    })


    it('Retry: the control runs the closure once and closes the toast; it closes on its own clock', () => {
        const retry = vi.fn()
        vaadinNotifier.show({ text: 'Request failed', variant: 'warning', onAction: retry, position: 'bottomStart' } as never, document.body)
        const { n, root } = drawn()
        expect(n.opened).toBe(true)
        expect(n.duration).toBe(0)
        expect(n.position).toBe('bottom-start')
        expect(n.getAttribute('theme')).toBe('warning')
        const button = root.querySelector('button')!
        expect(button.textContent).toBe('Retry')
        expect(root.textContent).toContain('Request failed')
        button.click()
        expect(retry).toHaveBeenCalledTimes(1)
        expect(n.opened).toBe(false)
        expect(shown).toEqual([])
    })

    it('an error stays until dismissed, whatever duration it arrived with, and ✕ dismisses it', () => {
        // owner, 2026-10-12: read in three seconds and gone, the reason a save failed was often never seen
        vaadinNotifier.show({ text: 'Save failed', variant: 'error', duration: 3000, onAction: () => {} } as never, document.body)
        const { n, root } = drawn()
        expect(n.duration).toBe(0)
        expect(n.getAttribute('theme')).toBe('error')
        const buttons = [...root.querySelectorAll('button')].map(b => b.textContent)
        expect(buttons).toEqual(['Retry', '✕'])
        // on the text's own row, whatever box the theme puts around it
        expect(root.children).toHaveLength(1)
        expect((root.firstElementChild as HTMLElement).style.display).toBe('flex')
        root.querySelectorAll('button')[1].click()
        expect(n.opened).toBe(false)
    })

    it('the renderer does not draw twice into the same root', () => {
        vaadinNotifier.show({ text: 'x', onAction: () => {} } as never, document.body)
        const { n, root } = drawn()
        n.renderer(root)
        expect(root.querySelectorAll('button')).toHaveLength(1)
    })

    it('Undo dispatches the server action on the initiator', () => {
        const initiator = document.createElement('div')
        document.body.appendChild(initiator)
        const seen: unknown[] = []
        initiator.addEventListener('action-requested', (e) => seen.push((e as CustomEvent).detail))
        vaadinNotifier.show({ text: 'Deleted', undoActionId: 'restore', undoParameters: { id: 3 }, undoLabel: 'Deshacer' } as never, initiator)
        const { root } = drawn()
        const button = root.querySelector('button')!
        expect(button.textContent).toBe('Deshacer')
        button.click()
        // serverNamed: the server named the action in its answer, so the component runs it even
        // though it never advertised it (mateu-component)
        expect(seen).toEqual([{ actionId: 'restore', parameters: { id: 3 }, serverNamed: true }])
    })

    it('a message with several actions draws one button per action (they replace the legacy undo)', () => {
        const run = vi.fn()
        vaadinNotifier.show({ text: 'Imported', undoActionId: 'old', title: 'Import',
            actions: [{ label: 'Open report', run }, { label: 'Undo', run: () => {} }] } as never, document.body)
        const { n, root } = drawn()
        expect([...root.querySelectorAll('button')].map(b => b.textContent)).toEqual(['Open report', 'Undo'])
        expect(root.querySelector('strong')!.textContent).toBe('Import')
        root.querySelector('button')!.click()
        expect(run).toHaveBeenCalledTimes(1)
        expect(n.opened).toBe(false)
        expect(announce).toHaveBeenCalledWith('Import. Imported', { politeness: 'polite' })
    })

    it('a sticky message stays until closed; one with the same key replaces the toast on screen', () => {
        vaadinNotifier.show({ text: 'Syncing…', persistence: 'sticky', key: 'sync' } as never, document.body)
        const first = drawn().n
        expect(first.duration).toBe(0)
        vaadinNotifier.show({ text: 'Synced', key: 'sync', duration: 3000 } as never, document.body)
        expect(first.opened).toBe(false)
    })

    it('closing the toast removes it from the document', () => {
        vaadinNotifier.show({ text: 'x', onAction: () => {} } as never, document.body)
        const { n } = drawn()
        n.dispatchEvent(new CustomEvent('opened-changed', { detail: { value: false } }))
        expect(n.isConnected).toBe(false)
    })
})
