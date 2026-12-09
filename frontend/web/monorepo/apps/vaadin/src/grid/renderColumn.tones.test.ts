// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
    for (const tag of ['vaadin-grid-column', 'vaadin-grid-sort-column', 'vaadin-grid-filter-column', 'vaadin-grid-column-group']) {
        if (!customElements.get(tag)) customElements.define(tag, class extends HTMLElement {})
    }
})

import { html, render } from 'lit'
import type { LitElement } from 'lit'
import { columnRenderer } from './renderColumn'

/**
 * Listing cells by value and by rule (wave 1 §2): an icon per value (tone + label as name and
 * tooltip), a cell tone from @ToneWhen (text colour; a status badge re-toned), and the blank group
 * columns of parent-span grouping.
 */
const cell = (item: Record<string, unknown>, column: Record<string, unknown>, container: Record<string, unknown> = {}) => {
    const c = { type: 'GridColumn', id: 'value', label: 'Value', ...column } as { id: string, dataType?: string, stereotype?: string }
    const vaadinColumn = Object.assign(document.createElement('div'), { path: c.id })
    vaadinColumn.dataset.dataType = c.dataType ?? ''
    vaadinColumn.dataset.stereotype = c.stereotype ?? ''
    const el = Object.assign(document.createElement('div'), container) as unknown as LitElement
    document.body.appendChild(el)
    const target = document.createElement('div')
    el.appendChild(target)
    render(html`${columnRenderer(item, { index: 0, item } as never, vaadinColumn as never, c as never, el, '', {}, {}, {}, {})}`, target)
    return target
}

afterEach(() => { document.body.innerHTML = '' })

describe('cells by value and by rule', () => {
    it('draws the icon of a value in its tone, named by its label', () => {
        const el = cell({ mode: 'SEA' }, { id: 'mode', icons: { SEA: { icon: 'vaadin:boat', tone: 'info', label: 'Sea' } } })
        const icon = el.querySelector('.mateu-value-icon') as HTMLElement
        expect(icon).not.toBeNull()
        expect(icon.dataset.tone).toBe('info')
        expect(icon.title).toBe('Sea')
        expect(el.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Sea')
    })

    it('a value with no icon entry is drawn as before', () => {
        const el = cell({ mode: 'AIR' }, { id: 'mode', icons: { SEA: { icon: 'vaadin:boat' } } })
        expect(el.querySelector('.mateu-value-icon')).toBeNull()
        expect(el.textContent).toContain('AIR')
    })

    it('a tone rule that holds colours the text, keeping the value', () => {
        const el = cell({ amount: -5 }, { id: 'amount', dataType: 'number', toneWhen: [{ expression: 'row.amount < 0', tone: 'danger' }] })
        const toned = el.querySelector('.mateu-cell-tone') as HTMLElement
        expect(toned.dataset.tone).toBe('danger')
        expect(el.textContent).toContain('5')
    })

    it('no rule holds: no tone', () => {
        const el = cell({ amount: 5 }, { id: 'amount', dataType: 'number', toneWhen: [{ expression: 'row.amount < 0', tone: 'danger' }] })
        expect(el.querySelector('.mateu-cell-tone')).toBeNull()
    })

    it('a status column keeps its badge, in the tone of the rule', () => {
        const el = cell({ state: 'OPEN', late: true }, { id: 'state', dataType: 'status', tones: { OPEN: 'info' },
            toneWhen: [{ expression: 'row.late', tone: 'danger' }] })
        expect(el.querySelector('[theme~="badge"]')?.getAttribute('theme')).toContain('error')
    })

    it('a group column of a row that does not start its group is blank', () => {
        const row = { ref: 'A1' }
        const el = cell(row, { id: 'ref' }, { isSpanBlank: (r: unknown, id: string) => r === row && id === 'ref' })
        expect(el.querySelector('.mateu-span-blank')).not.toBeNull()
        expect(el.textContent?.trim()).toBe('')
    })
})
