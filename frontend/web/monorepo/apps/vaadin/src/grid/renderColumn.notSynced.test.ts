// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { html, render } from 'lit'
import type { LitElement } from 'lit'
import { columnRenderer } from './renderColumn'

/**
 * A row the offline session marked (`_mateuNotSynced`: changed on this device, not yet accepted by
 * the server — offline-sync.md §7) carries "Not synced" next to its link; nowhere else.
 */
const draw = (item: Record<string, unknown>, column: Record<string, unknown>) => {
    const el = document.createElement('div') as unknown as LitElement
    document.body.appendChild(el)
    const vaadinColumn = { path: 'title', dataset: { dataType: '', stereotype: '' } }
    render(html`${columnRenderer(item, { index: 0, item } as never, vaadinColumn as never, column as never, el, '', {}, {}, {}, {})}`, el)
    return el as unknown as HTMLElement
}

describe('the "Not synced" mark of a listing row', () => {
    it('on the link column of a row changed offline', () => {
        const cell = draw({ id: 'a', title: 'Fix pump', _mateuNotSynced: 'pending' }, { type: 'GridColumn', id: 'title', label: 'Title', actionId: 'view' })
        expect(cell.querySelector('[data-testid="not-synced"]')?.textContent).toBe('Not synced')
        expect(cell.textContent).toContain('Fix pump')
    })

    it('not on other columns, nor on rows the server holds as they are', () => {
        expect(draw({ id: 'a', title: 'Fix pump', _mateuNotSynced: 'pending' }, { type: 'GridColumn', id: 'title', label: 'Title' }).querySelector('[data-testid="not-synced"]')).toBeNull()
        expect(draw({ id: 'a', title: 'Fix pump' }, { type: 'GridColumn', id: 'title', label: 'Title', actionId: 'view' }).querySelector('[data-testid="not-synced"]')).toBeNull()
    })
})
