// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import './mateu-table-crud'
import type { MateuTableCrud } from './mateu-table-crud'
import { componentRenderer, ComponentRenderer } from './renderers/ComponentRenderer'
import { BasicComponentRenderer } from './renderers/BasicComponentRenderer'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'

// A search with no hits used to say "Nothing here yet." — the text of an empty store — and offered
// no way back to the rows.
class TestRenderer extends BasicComponentRenderer {}
beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))
afterEach(() => { document.body.innerHTML = ''; document.documentElement.lang = 'en'; window.history.replaceState({}, '', '/') })

const mount = async (state: Record<string, unknown>, over: Record<string, unknown> = {}, data: Record<string, unknown> = {}) => {
    const el = document.createElement('mateu-table-crud') as MateuTableCrud & Record<string, any>
    el.id = 'crud'
    el.component = { id: 'crud', type: 'ClientSide', children: [], metadata: {
        type: ComponentMetadataType.Crud, title: 'Orders', pageSize: 10, toolbar: [],
        filters: [{ fieldId: 'status', label: 'Status' }, { fieldId: 'day', label: 'Day', stereotype: 'dateRange' }],
        columns: [{ type: 'ClientSide', metadata: { type: 'GridColumn', id: 'id', label: 'Id' } }], ...over } } as never
    el.state = state
    el.appState = {}
    el.appData = {}
    el.data = { crud: { page: { pageNumber: 0, pageSize: 10, totalElements: 0, content: [] }, ...data } }
    el.baseUrl = ''
    const events: { type: string, detail: any }[] = []
    for (const type of ['action-requested', 'filter-reset-requested']) {
        el.addEventListener(type, e => events.push({ type, detail: (e as CustomEvent).detail }))
    }
    document.body.appendChild(el)
    await el.updateComplete
    // the opening hydrates the conditions from the URL; here they are what a search left in the state
    el.state = { ...el.state, ...state }
    ;(el as unknown as { endLoading(): void }).endLoading()
    await el.updateComplete
    return { el, events, root: (el.shadowRoot ?? el) as ParentNode & Node }
}

const clearButton = (root: ParentNode) => root.querySelector<HTMLButtonElement>('.mateu-clear-conditions')

describe('a listing without rows', () => {
    for (const layout of ['list', 'cards', 'masterDetail', 'tree', 'table']) {
        it(`${layout}: says nothing matches, with a way to clear, when a search narrows it`, async () => {
            const { root } = await mount({ searchText: 'zzz' }, { gridLayout: layout })
            expect(root.textContent).toContain('Nothing matches your search or filters.')
            expect(root.textContent).not.toContain('Nothing here yet.')
            expect(clearButton(root)?.textContent).toBe('Clear search and filters')
        })
        it(`${layout}: keeps the empty store's text when nothing narrows it`, async () => {
            const { root } = await mount({}, { gridLayout: layout })
            expect(root.textContent).toContain(layout === 'table' ? 'No data.' : 'Nothing here yet.')
            expect(clearButton(root)).toBeNull()
        })
    }

    it("keeps the listing's own message and still offers to clear", async () => {
        const { root } = await mount({ status: 'OPEN' }, { gridLayout: 'list' }, { emptyStateMessage: 'No open orders' })
        expect(root.textContent).toContain('No open orders')
        expect(clearButton(root)).not.toBeNull()
    })

    // declared on the listing (YAML `emptyStateMessage:`), not sent with the rows: a rowsSource has none
    for (const layout of ['list', 'cards', 'masterDetail', 'tree']) {
        it(`${layout}: says the message the listing declares, with the page's values`, async () => {
            const { root } = await mount({ city: 'Palma' }, { gridLayout: layout, emptyStateMessage: 'No rooms in ${state.city}' })
            expect(root.textContent).toContain('No rooms in Palma')
            expect(root.textContent).not.toContain('Nothing here yet.')
        })
    }

    it('clearing drops the text and every filter, ranges included, and searches from the first page', async () => {
        const { el, events, root } = await mount({ searchText: 'zzz', status: 'OPEN', day_from: '2026-01-01', page: 2, note: 'kept' }, { gridLayout: 'list' })
        clearButton(root)!.click()
        expect(el.state).toMatchObject({ page: 0, note: 'kept' })
        for (const key of ['searchText', 'status', 'day_from', 'day_to', 'ids']) expect(el.state[key]).toBeUndefined()
        expect(events.find(e => e.type === 'filter-reset-requested')?.detail.fieldIds).toContain('day_from')
        const search = events.filter(e => e.type === 'action-requested' && e.detail.actionId === 'search').at(-1)!
        expect(search.detail.parameters._searchState.searchText).toBeUndefined()
        expect(window.location.search).not.toContain('zzz')
    })

    it('speaks the page language', async () => {
        document.documentElement.lang = 'es'
        const { root } = await mount({ searchText: 'zzz' }, { gridLayout: 'list' })
        expect(root.textContent).toContain('Nada coincide con la búsqueda o los filtros.')
        expect(clearButton(root)?.textContent).toBe('Quitar búsqueda y filtros')
    })
})
