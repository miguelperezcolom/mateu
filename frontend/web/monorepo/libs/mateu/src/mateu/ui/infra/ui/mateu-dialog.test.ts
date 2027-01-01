// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import './mateu-dialog'
import type { MateuDialog } from './mateu-dialog'

/**
 * The neutral modal dialog's accessibility contract: it announces itself as a modal dialog with a
 * name, takes the focus on open and gives it back on close, and Esc closes only the dialog the key
 * was pressed in (nested overlays unwind one at a time).
 */
describe('mateu-dialog', () => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)))

    const open = async (metadata: Record<string, unknown>, parent: Node = document.body) => {
        const dialog = document.createElement('mateu-dialog') as MateuDialog
        dialog.component = { type: 'ClientSide', id: 'dlg', children: [],
            metadata: { type: 'Dialog', ...metadata } } as never
        parent.appendChild(dialog)
        await dialog.updateComplete
        return dialog
    }
    const panelOf = (d: MateuDialog) => d.shadowRoot!.querySelector('[role="dialog"]') as HTMLElement

    afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })

    it('is a named modal dialog', async () => {
        const d = await open({ headerTitle: 'Edit contact' })
        const panel = panelOf(d)
        expect(panel.getAttribute('aria-modal')).toBe('true')
        expect(panel.getAttribute('aria-label')).toBe('Edit contact')
        expect(d.shadowRoot!.querySelector('.dialog-title')!.textContent).toBe('Edit contact')
    })

    it('falls back to a generic name when it has no title', async () => {
        const d = await open({})
        expect(panelOf(d).getAttribute('aria-label')).toBe('Dialog')
    })

    it('only its body scrolls: the header, the footer and the buttons of a form in it stay', async () => {
        const d = await open({ headerTitle: 'Migrate', content: { type: 'ClientSide', id: 't', metadata: { type: 'Text', text: 'x' }, children: [] } })
        const body = d.shadowRoot!.querySelector('.dialog-body') as HTMLElement
        expect(getComputedStyle(panelOf(d)).overflow).toBe('hidden')
        expect(getComputedStyle(body).overflow).toBe('auto')
        expect(getComputedStyle(body).getPropertyValue('--mateu-form-buttons-position').trim()).toBe('sticky')
    })

    it('a long body with nothing to focus in it takes the focus, so the keyboard can scroll it', async () => {
        let resized = () => {}
        vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { resized = cb } observe() {} disconnect() {} })
        const d = await open({ headerTitle: 'Terms', content: { type: 'ClientSide', id: 't', metadata: { type: 'Text', text: 'x' }, children: [] } })
        const body = d.shadowRoot!.querySelector('.dialog-body') as HTMLElement
        resized()
        expect(body.hasAttribute('tabindex')).toBe(false)
        Object.defineProperty(body, 'scrollHeight', { value: 900 })
        resized()
        expect(body.tabIndex).toBe(0)
        vi.unstubAllGlobals()
    })

    it('a modeless dialog is not modal', async () => {
        const d = await open({ modeless: true, headerTitle: 'Help' })
        expect(panelOf(d).getAttribute('aria-modal')).toBe('false')
    })

    it('takes the focus on open and gives it back on close', async () => {
        const opener = document.createElement('button')
        opener.textContent = 'open'
        document.body.appendChild(opener)
        opener.focus()
        expect(document.activeElement).toBe(opener)

        const d = await open({ headerTitle: 'T' })
        await frame()
        // nothing tabbable inside (jsdom has no layout) → the panel itself owns the focus
        expect(d.shadowRoot!.activeElement).toBe(panelOf(d))

        d.close()
        expect(document.activeElement).toBe(opener)
    })

    it('a modeless dialog does not steal the focus', async () => {
        const opener = document.createElement('button')
        document.body.appendChild(opener)
        opener.focus()
        await open({ modeless: true })
        await frame()
        expect(document.activeElement).toBe(opener)
    })

    it('Esc closes it, and only the one the key was pressed in', async () => {
        const outer = await open({ headerTitle: 'outer' })
        const inner = await open({ headerTitle: 'inner' }, outer)
        inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
        expect(inner.opened).toBe(false)
        expect(outer.opened).toBe(true)
    })

    it('the header close button closes it and unmounts it after the fade-out', async () => {
        vi.useFakeTimers()
        const d = await open({ headerTitle: 'T', closeButtonOnHeader: true })
        const btn = d.shadowRoot!.querySelector('.dialog-close') as HTMLButtonElement
        expect(btn.getAttribute('aria-label')).toBeTruthy()
        btn.click()
        expect(d.opened).toBe(false)
        vi.advanceTimersByTime(600)
        expect(d.isConnected).toBe(false)
    })

    it('a click on the backdrop closes a modal one, but not a modeless one', async () => {
        const modal = await open({})
        const backdrop = modal.shadowRoot!.querySelector('.backdrop') as HTMLElement
        backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        expect(modal.opened).toBe(false)

        const modeless = await open({ modeless: true })
        ;(modeless.shadowRoot!.querySelector('.backdrop') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }))
        expect(modeless.opened).toBe(true)
    })

    it('a click inside the panel does not close it', async () => {
        const d = await open({ headerTitle: 'T' })
        panelOf(d).dispatchEvent(new MouseEvent('click', { bubbles: true }))
        expect(d.opened).toBe(true)
    })

    it('honours _closeAfterMillis from a fragment', async () => {
        vi.useFakeTimers()
        const d = await open({ headerTitle: 'T' })
        d.applyFragment({ targetComponentId: 'dlg', state: { _closeAfterMillis: 1000 } } as never)
        vi.advanceTimersByTime(1001)
        expect(d.opened).toBe(false)
    })

    it('seeds its state from initialData and interpolates the title with it', async () => {
        const d = await open({ headerTitle: '${state.name}', initialData: { name: 'Ada' } })
        await d.updateComplete
        expect(d.state).toEqual({ name: 'Ada' })
        expect(panelOf(d).getAttribute('aria-label')).toBe('Ada')
    })

    it('top and left place it instead of centring it, and resizable gives it a corner to pull', async () => {
        const d = await open({ headerTitle: 'Notes', top: '8rem', left: '4rem', resizable: true })
        const style = panelOf(d).getAttribute('style')!
        expect(style).toContain('position:fixed')
        expect(style).toContain('top:8rem')
        expect(style).toContain('left:4rem')
        expect(style).toContain('resize:both')
    })

    it('a draggable dialog moves with its header, and a press on its close button is not a drag', async () => {
        const d = await open({ headerTitle: 'Notes', draggable: true, closeButtonOnHeader: true, modeless: true })
        const header = d.shadowRoot!.querySelector('.dialog-header') as HTMLElement
        const press = (target: Element, x: number, y: number) =>
            target.dispatchEvent(Object.assign(new MouseEvent('pointerdown', { bubbles: true, composed: true, clientX: x, clientY: y, button: 0 })))
        press(d.shadowRoot!.querySelector('.dialog-close')!, 10, 10)
        window.dispatchEvent(new MouseEvent('pointermove', { clientX: 200, clientY: 200 }))
        window.dispatchEvent(new MouseEvent('pointerup'))
        await d.updateComplete
        expect(panelOf(d).getAttribute('style')).not.toContain('translate')
        press(header.querySelector('.dialog-title')!, 100, 100)
        window.dispatchEvent(new MouseEvent('pointermove', { clientX: 160, clientY: 130 }))
        window.dispatchEvent(new MouseEvent('pointerup'))
        await d.updateComplete
        expect(panelOf(d).getAttribute('style')).toContain('translate:60px 30px')
        // released: moving on does nothing
        window.dispatchEvent(new MouseEvent('pointermove', { clientX: 400, clientY: 400 }))
        await d.updateComplete
        expect(panelOf(d).getAttribute('style')).toContain('translate:60px 30px')
    })

    it('a dialog that is not draggable stays where it is', async () => {
        const d = await open({ headerTitle: 'Notes' })
        const header = d.shadowRoot!.querySelector('.dialog-header') as HTMLElement
        header.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true, clientX: 0, clientY: 0, button: 0 }))
        window.dispatchEvent(new MouseEvent('pointermove', { clientX: 50, clientY: 50 }))
        window.dispatchEvent(new MouseEvent('pointerup'))
        await d.updateComplete
        expect(panelOf(d).getAttribute('style')).not.toContain('translate')
    })
})
