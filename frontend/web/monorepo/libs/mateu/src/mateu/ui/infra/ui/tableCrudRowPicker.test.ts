// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import './mateu-table-crud'
import type { MateuTableCrud } from './mateu-table-crud'
import { componentRenderer, ComponentRenderer } from './renderers/ComponentRenderer'
import { BasicComponentRenderer } from './renderers/BasicComponentRenderer'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'

// A listing whose bulk button needs checked rows, drawn as a list or as cards, had nothing to check them with.
class TestRenderer extends BasicComponentRenderer {}
beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))
afterEach(() => { document.body.innerHTML = '' })

const ROWS = [{ id: '1', guest: 'Ann' }, { id: '2', guest: 'Bob' }]

const mount = async (over: Record<string, unknown>) => {
    const el = document.createElement('mateu-table-crud') as MateuTableCrud & Record<string, any>
    el.id = 'crud'
    el.component = { id: 'crud', type: 'ClientSide', children: [], metadata: {
        type: ComponentMetadataType.Crud, title: 'Guests', pageSize: 10, toolbar: [], filters: [],
        columns: [{ type: 'ClientSide', metadata: { type: 'GridColumn', id: 'guest', label: 'Guest', identifier: true } }], ...over } } as never
    Object.assign(el, { state: {}, appState: {}, appData: {}, baseUrl: '' })
    el.data = { crud: { page: { pageNumber: 0, pageSize: 10, totalElements: 2, content: ROWS } } }
    const seen: string[] = []
    for (const type of ['action-requested', 'mateu-selection-changed']) el.addEventListener(type, () => seen.push(type))
    document.body.appendChild(el)
    await el.updateComplete
    ;(el as unknown as { endLoading(): void }).endLoading()
    await el.updateComplete
    seen.length = 0
    const boxes = () => [...((el.shadowRoot ?? el) as ParentNode).querySelectorAll<HTMLInputElement>('.crud-row-picker')]
    return { el, seen, boxes }
}

describe('rows that load as one scrolls', () => {
    let seen: ((entries: { isIntersecting: boolean }[]) => void) | undefined
    beforeAll(() => {
        vi.stubGlobal('IntersectionObserver', class { constructor(cb: never) { seen = cb } observe() {} disconnect() {} })
    })
    afterAll(() => { vi.unstubAllGlobals() })

    it('asks for the next page once, keeps what is checked, and stops at the last row', async () => {
        const { el, boxes } = await mount({ gridLayout: 'list', rowsSelectionEnabled: true, infiniteScrolling: true, pageSize: 2 })
        expect((el.shadowRoot ?? el).querySelector('.crud-more')).toBeNull()
        el.data = { crud: { page: { pageNumber: 0, pageSize: 2, totalElements: 3, content: ROWS } } }
        await el.updateComplete
        boxes()[0].click()
        const asked: any[] = []
        el.addEventListener('action-requested', (e: Event) => asked.push((e as CustomEvent).detail))
        seen!([{ isIntersecting: false }])
        expect(asked).toHaveLength(0)
        seen!([{ isIntersecting: true }])
        seen!([{ isIntersecting: true }])
        expect(asked.map(a => [a.actionId, a.parameters._searchState.page, a.parameters._searchState.size])).toEqual([['search', 1, 2]])
        expect(el.state.crud_selected_items).toEqual([ROWS[0]])
    })
})

describe('the boxes of a list and of cards', () => {
    for (const gridLayout of ['list', 'cards']) {
        it(`${gridLayout}: checks and unchecks a row without opening it`, async () => {
            const { el, seen, boxes } = await mount({ gridLayout, rowsSelectionEnabled: true })
            expect(boxes().map(b => b.getAttribute('aria-label'))).toEqual(['Ann', 'Bob'])
            boxes()[1].click()
            await el.updateComplete
            expect(el.state.crud_selected_items).toEqual([ROWS[1]])
            expect(boxes().map(b => b.checked)).toEqual([false, true])
            expect(seen).toEqual(['mateu-selection-changed'])
            boxes()[1].click()
            await el.updateComplete
            expect(el.state.crud_selected_items).toEqual([])
        })
        it(`${gridLayout}: has none where nothing uses a selection`, async () => {
            expect((await mount({ gridLayout })).boxes()).toEqual([])
        })
    }
})
