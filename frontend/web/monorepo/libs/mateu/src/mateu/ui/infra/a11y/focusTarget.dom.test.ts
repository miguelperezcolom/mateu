// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { findTarget, focusTarget } from './focusTarget.ts'

const shadowed = (host: HTMLElement, html: string) => {
    host.attachShadow({ mode: 'open' }).innerHTML = html
    return host
}

describe('the Focus command', () => {
    afterEach(() => { document.body.innerHTML = '' })

    it('finds a field by its field id before a plain id, across shadow roots', () => {
        document.body.innerHTML = '<p id="amount"></p><div id="host"></div>'
        const root = shadowed(document.getElementById('host')!, '<mateu-field></mateu-field>').shadowRoot!
        const field = root.querySelector('mateu-field') as HTMLElement & { field?: unknown }
        field.field = { fieldId: 'amount' }
        expect(findTarget(document, 'amount')).toBe(field)
        expect(findTarget(document, 'nothing')).toBeNull()
    })

    it('focuses the control of a target the answer is still drawing, and shows it', async () => {
        focusTarget(() => document, 'late')
        await new Promise(r => setTimeout(r, 60))
        document.body.innerHTML = '<div id="late"></div>'
        const late = document.getElementById('late')!
        const input = shadowed(late, '<label>Amount</label><input>').shadowRoot!.querySelector('input')!
        const seen = late.scrollIntoView = vi.fn()
        await vi.waitFor(() => expect(late.shadowRoot!.activeElement).toBe(input))
        expect(seen).toHaveBeenCalled()
    })

    it('only brings into view what cannot take the focus', async () => {
        document.body.innerHTML = '<div id="row">Row</div>'
        const row = document.getElementById('row')!
        const seen = row.scrollIntoView = vi.fn()
        focusTarget(() => document, 'row')
        await vi.waitFor(() => expect(seen).toHaveBeenCalled())
        expect(document.activeElement).toBe(document.body)
    })
})
