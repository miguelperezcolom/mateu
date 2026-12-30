// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import './mateu-table-crud'
import type { MateuTableCrud } from './mateu-table-crud'
import { componentRenderer, ComponentRenderer } from './renderers/ComponentRenderer'
import { BasicComponentRenderer } from './renderers/BasicComponentRenderer'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'
import { registerExternalJsonMock } from '@infra/http/externalOptions'
import { writeColumnPrefs } from '../columnPrefsStore'
import { saveView, setDefaultView } from '../savedViewsStore'
import { setRestSourceCatalogue } from '@infra/http/restSourceCatalogue'
import { ExternalRestError } from '@infra/http/serviceMessage'
import { setNotifier } from '@application/Notifier'

/**
 * mateu-table-crud's behaviour around the rows: the URL as the source of truth for page/sort/
 * filters, the toolbar (routes, import, selection-gated bulk actions), row actions in the list/
 * card/tree/master-detail layouts, external-REST listings and the user's column prefs.
 */
class TestRenderer extends BasicComponentRenderer {}
beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))

const col = (id: string, over: Record<string, unknown> = {}) => ({ id: 'col-' + id, type: 'ClientSide', metadata: { type: 'GridColumn', id, label: id.toUpperCase(), dataType: 'string', ...over } })

const crud = (over: Record<string, unknown> = {}, id = 'crud') => ({
    id, type: 'ClientSide', children: [],
    metadata: {
        type: ComponentMetadataType.Crud, title: 'Orders', pageSize: 10, toolbar: [],
        filters: [{ fieldId: 'customer', label: 'Customer', dataType: 'string' },
            { fieldId: 'date', label: 'Date', dataType: 'date', stereotype: 'dateRange' }],
        columns: [col('id', { identifier: true }), col('customer'), col('paid', { dataType: 'bool' })],
        ...over,
    },
})

const rows = [{ id: 'A1', customer: 'Ana', paid: true }, { id: 'B2', customer: 'Bob', paid: false }]

type Captured = { type: string, detail: any }

const mount = async (component: unknown, content: unknown[] | undefined, extra: Record<string, unknown> = {}, parent: HTMLElement = document.body) => {
    const el = document.createElement('mateu-table-crud') as MateuTableCrud & Record<string, any>
    el.id = (component as { id: string }).id
    el.component = component as never
    el.state = {}
    el.appState = {}
    el.appData = {}
    el.data = content ? { [el.id]: { page: { pageNumber: 0, pageSize: 10, totalElements: content.length, content } } } : {}
    el.baseUrl = ''
    Object.assign(el, extra)
    const events: Captured[] = []
    for (const type of ['action-requested', 'route-changed', 'navigate-to-requested']) {
        el.addEventListener(type, (e) => events.push({ type, detail: (e as CustomEvent).detail }))
    }
    parent.appendChild(el)
    await el.updateComplete
    await el.updateComplete
    const actions = () => events.filter(e => e.type === 'action-requested').map(e => e.detail)
    return { el, events, actions, root: (el.shadowRoot ?? el) as ParentNode }
}

const settle = () => new Promise(r => setTimeout(r, 0))

beforeEach(() => history.replaceState(null, '', '/orders'))
afterEach(() => {
    document.body.innerHTML = ''
    localStorage.clear()
    registerExternalJsonMock(null)
    setRestSourceCatalogue([])
    history.replaceState(null, '', '/')
})

describe('the URL is the listing\'s memory', () => {
    it('a deep link with page, sort and filters searches for exactly that on mount', async () => {
        history.replaceState(null, '', '/orders?page=2&sort=customer:asc&customer=An&date_from=2024-01-01&other=x')
        const { actions } = await mount(crud(), undefined)
        const search = actions().find(a => a.actionId === 'search')
        expect(search).toBeDefined()
        expect(search.parameters._searchState).toMatchObject({
            // `asc` from a typed link reaches the server as the wire's `ascending` (sortDirection.ts):
            // the server only knows the two words and answered `asc` with "Something went wrong"
            page: 2, size: 10, sort: [{ fieldId: 'customer', direction: 'ascending' }],
            customer: 'An', date_from: '2024-01-01',
        })
        // a param that is not a filter of this listing is not hydrated into its state
        expect(search.parameters._searchState.other).toBeUndefined()
        // and the URL keeps saying the same thing
        expect(window.location.search).toContain('page=2')
        expect(window.location.search).toContain('other=x')
    })

    it('?q= is read as the search text and rewritten as searchText once the listing owns the URL', async () => {
        history.replaceState(null, '', '/orders?q=madrid')
        const { actions } = await mount(crud(), undefined)
        expect(actions().find(a => a.actionId === 'search').parameters._searchState.searchText).toBe('madrid')
        expect(window.location.search).toBe('?searchText=madrid')
    })

    it('the default saved view goes into the ONE opening search (it used to race an unfiltered one)', async () => {
        saveView('/orders', { name: 'Ana\'s', values: { customer: 'Ana', unknown: 'x' } })
        setDefaultView('/orders', 'Ana\'s')
        const { actions } = await mount(crud(), undefined)
        // asked for at once, on mount — so it stands in for the enclosing component's OnLoad search
        // (onLoadTimes.ts) instead of following it a tick later
        expect(actions().filter(a => a.actionId === 'search')).toHaveLength(1)
        await settle()
        const searches = actions().filter(a => a.actionId === 'search')
        expect(searches).toHaveLength(1)
        expect(searches[0].parameters._searchState).toMatchObject({ customer: 'Ana', page: 0 })
        // only the listing's own filters are taken from the view
        expect(searches[0].parameters._searchState.unknown).toBeUndefined()
        // the page the user opened, with its view on: the URL says it, without a new history entry
        expect(new URLSearchParams(window.location.search).get('customer')).toBe('Ana')
    })

    it('filters in the URL win over the default saved view', async () => {
        saveView('/orders', { name: 'mine', values: { customer: 'Ana' } })
        setDefaultView('/orders', 'mine')
        history.replaceState(null, '', '/orders?customer=Bob')
        const { actions } = await mount(crud(), undefined)
        const searches = actions().filter(a => a.actionId === 'search')
        expect(searches).toHaveLength(1)
        expect(searches[0].parameters._searchState.customer).toBe('Bob')
    })

    it('a view that is not the default one is not applied on opening', async () => {
        saveView('/orders', { name: 'mine', values: { customer: 'Ana' } })
        const { actions } = await mount(crud(), rows)
        expect(actions().filter(a => a.actionId === 'search')).toHaveLength(0)
    })

    it('a plain URL does not search on mount (the server trigger does that)', async () => {
        const { actions } = await mount(crud(), rows)
        expect(actions().filter(a => a.actionId === 'search')).toHaveLength(0)
    })

    it('search() starts from page 0, clears the selection, writes the filters to the URL and asks the server', async () => {
        const { el, actions } = await mount(crud(), rows)
        el.state = { ...el.state, page: 3, customer: 'Bo', date_to: '2024-02-01', crud_selected_items: [rows[0]] }
        el.search()
        const search = actions().at(-1)
        expect(search.actionId).toBe('search')
        expect(search.parameters).toMatchObject({ crudId: 'crud', _searchState: { page: 0, size: 10, customer: 'Bo', crud_selected_items: [] } })
        const params = new URLSearchParams(window.location.search)
        expect(params.get('customer')).toBe('Bo')
        expect(params.get('date_to')).toBe('2024-02-01')
        expect(params.has('page')).toBe(false)
    })

    it('a page change keeps the page in the URL and asks for that page at the declared size', async () => {
        const { el, actions } = await mount(crud(), rows)
        el.state = { ...el.state, sort: [{ fieldId: 'customer', direction: 'desc' }] }
        el.pageChanged(new CustomEvent('page-changed', { detail: { page: 4 } }))
        expect(actions().at(-1).parameters._searchState).toMatchObject({ page: 4, size: 10 })
        const params = new URLSearchParams(window.location.search)
        expect(params.get('page')).toBe('4')
        expect(params.get('sort')).toBe('customer:desc')
        // the rows being replaced are cleared so the listing shows it is loading
        expect(el.data.crud.page.content).toEqual([])
    })

    it('infinite scrolling asks for more with the page and size the grid gives, without clearing rows', async () => {
        const { el, actions } = await mount(crud({ infiniteScrolling: true, pageSize: 0 }), rows)
        const callback = () => {}
        el.fetchMoreElements(new CustomEvent('fetch-more-elements', { detail: { params: { page: 1, pageSize: 25 }, callback } }))
        const search = actions().at(-1)
        expect(search.parameters._searchState).toMatchObject({ page: 1, size: 25 })
        expect(search.callback).toBe(callback)
        expect(el.data.crud.page.content).toHaveLength(2)
    })

    it('a read-only filter (the listing\'s scope) never reaches the query string', async () => {
        const { el } = await mount(crud({ filters: [{ fieldId: 'hotel', dataType: 'string', readOnly: true }] }), rows)
        el.state = { ...el.state, hotel: 'H1' }
        el.search()
        expect(window.location.search).toBe('')
    })

    it('the same listing reached again with another query starts over from the URL', async () => {
        history.replaceState(null, '', '/orders?customer=Ana')
        const { el, actions } = await mount(crud(), undefined)
        expect(actions().at(-1).parameters._searchState.customer).toBe('Ana')
        history.replaceState(null, '', '/orders?date_from=2024-03-01')
        el.component = { ...crud() } as never
        await el.updateComplete
        const last = actions().at(-1).parameters._searchState
        expect(last.date_from).toBe('2024-03-01')
        expect(last.customer).toBeUndefined()
    })

    it('a re-render with a fresh server state puts back the filters the URL still names', async () => {
        history.replaceState(null, '', '/orders?customer=Ana')
        const { el } = await mount(crud(), undefined)
        el.state = { page: 0 }
        el.component = { ...el.component } as never
        await el.updateComplete
        expect(el.state.customer).toBe('Ana')
    })
})

describe('the crud header and toolbar', () => {
    it('shows the title and subtitle interpolated against the state', async () => {
        const { root } = await mount(crud({ title: 'Orders of ${state.who}', subtitle: 'since ${state.since}' }), rows, { state: { who: 'Ana', since: '2024' } })
        expect(root.querySelector('h2')?.textContent).toBe('Orders of Ana')
        expect(root.textContent).toContain('since 2024')
    })

    it('a back button reads as a chevron and dispatches its action; cancel and actions are split by a divider', async () => {
        const { root, actions } = await mount(crud({ toolbar: [
            { id: 'back', actionId: 'back', label: 'Back' },
            { id: 'cancel', actionId: 'cancel-edit', label: 'Cancel' },
            { id: 'save', actionId: 'save', label: 'Save' },
        ] }), rows)
        const chevron = root.querySelector('.back-chevron') as HTMLButtonElement
        expect(chevron.getAttribute('aria-label')).toBe('Back')
        chevron.click()
        expect(actions().at(-1).actionId).toBe('back')
        expect(root.querySelector('.toolbar-divider')).not.toBeNull()
    })

    it('a toolbar button with a route navigates on the client instead of running an action', async () => {
        const { root, events } = await mount(crud({ toolbar: [{ id: 'new', actionId: 'new', label: 'New', route: '/orders/new/${state.kind}' }] }), rows, { state: { kind: 'b2b' } })
        ;(root.querySelector('[data-action-id="new"]') as HTMLButtonElement).click()
        expect(events.map(e => e.type)).toEqual(['route-changed', 'navigate-to-requested'])
        expect(events[0].detail.route).toBe('/orders/new/b2b')
    })

    it('a route that cannot be resolved yet falls back to the action', async () => {
        const { root, actions } = await mount(crud({ toolbar: [{ id: 'new', actionId: 'new', label: 'New', route: '/orders/${state.order.id}' }] }), rows)
        ;(root.querySelector('[data-action-id="new"]') as HTMLButtonElement).click()
        expect(actions().at(-1).actionId).toBe('new')
    })

    it('a bulk action is disabled with nothing selected, enabled with a selection, and carries it', async () => {
        const { el, root, actions } = await mount(crud({ toolbar: [{ id: 'del', actionId: 'delete', label: 'Delete', rowsSelectedRequired: true }] }), rows)
        const button = () => root.querySelector('[data-action-id="del"]') as HTMLButtonElement
        expect(button().disabled).toBe(true)
        el.state = { ...el.state, crud_selected_items: [rows[1]] }
        await el.updateComplete
        expect(button().disabled).toBe(false)
        button().click()
        expect(actions().at(-1)).toMatchObject({ actionId: 'delete', parameters: { crud_selected_items: [rows[1]] } })
    })

    it('rows refreshed in place (a delete, its Undo) drop the selection of a row that is gone', async () => {
        const three = [{ id: 'A1', customer: 'Ana', _rowNumber: 0 }, { id: 'B2', customer: 'Bob', _rowNumber: 1 },
            { id: 'C3', customer: 'Cid', _rowNumber: 2 }]
        const { el, root } = await mount(crud({ toolbar: [{ id: 'del', actionId: 'delete', label: 'Delete', rowsSelectedRequired: true }] }), three)
        const button = () => root.querySelector('[data-action-id="del"]') as HTMLButtonElement
        el.state = { ...el.state, idFieldForRow: 'id', crud_selected_items: [three[1]] }
        await el.updateComplete
        expect(button().disabled).toBe(false)
        const heard: string[] = []
        el.addEventListener('mateu-selection-changed', () => heard.push('changed'))
        // the listing-changed search answers the rows without B2: C3 moved into its position
        const afterDelete = [{ id: 'A1', customer: 'Ana', _rowNumber: 0 }, { id: 'C3', customer: 'Cid', _rowNumber: 1 }]
        el.data = { crud: { page: { pageNumber: 0, pageSize: 10, totalElements: 2, content: afterDelete } } }
        await el.updateComplete
        expect(el.state.crud_selected_items).toEqual([])
        expect(button().disabled).toBe(true)
        expect(heard).toEqual(['changed'])
        // the component around re-binds its own (stale) copy of the selection: still nothing selected
        el.state = { ...el.state, crud_selected_items: [three[1]] }
        await el.updateComplete
        expect(el.state.crud_selected_items).toEqual([])
        // the Undo brings B2 back: it is not selected again
        el.data = { crud: { page: { pageNumber: 0, pageSize: 10, totalElements: 3, content: three.map(r => ({ ...r })) } } }
        await el.updateComplete
        expect(el.state.crud_selected_items).toEqual([])
    })

    it('rows refreshed in place keep the selection of a row that is still there', async () => {
        const { el } = await mount(crud(), rows)
        el.state = { ...el.state, idFieldForRow: 'id', crud_selected_items: [rows[0]] }
        await el.updateComplete
        const fresh = rows.map(r => ({ ...r }))
        el.data = { crud: { page: { pageNumber: 0, pageSize: 10, totalElements: 2, content: fresh } } }
        await el.updateComplete
        expect(el.state.crud_selected_items).toHaveLength(1)
        expect(el.state.crud_selected_items[0]).toBe(fresh[0])
    })

    it('an older server: the selection gate is read off the enclosing component\'s advertised action', async () => {
        const host = document.createElement('mateu-component') as HTMLElement & { component?: unknown }
        host.component = { actions: [{ id: 'archive', rowsSelectedRequired: true }] }
        document.body.appendChild(host)
        const { root } = await mount(crud({ toolbar: [{ id: 'arch', actionId: 'archive', label: 'Archive' }] }), rows, {}, host)
        expect((root.querySelector('[data-action-id="arch"]') as HTMLButtonElement).disabled).toBe(true)
    })

    it('Import opens the upload dialog; Cancel and a click on the backdrop close it', async () => {
        const { el, root } = await mount(crud({ toolbar: [{ id: 'imp', actionId: 'import', label: 'Import' }] }), rows)
        ;(root.querySelector('[data-action-id="imp"]') as HTMLButtonElement).click()
        await el.updateComplete
        expect(root.querySelector('.crud-modal input[type="file"]')).not.toBeNull()
        ;(root.querySelector('.crud-modal .crud-btn') as HTMLButtonElement).click()
        await el.updateComplete
        expect(root.querySelector('.crud-modal')).toBeNull()
        el.showImportDialog = true
        await el.updateComplete
        ;(root.querySelector('.crud-modal-backdrop') as HTMLElement).click()
        await el.updateComplete
        expect(root.querySelector('.crud-modal')).toBeNull()
    })

    it('a finished upload asks the server to process the file', async () => {
        const { el, actions } = await mount(crud(), rows)
        el.showImportDialog = true
        el.handleImportUploadSuccess(new CustomEvent('x', { detail: { xhr: { responseText: 'file-7' } } }))
        expect(el.showImportDialog).toBe(false)
        expect(actions().at(-1)).toMatchObject({ actionId: 'process-import', parameters: { fileId: 'file-7' } })
    })

    it('a file picked in the dialog is uploaded and the id the server answered is processed', async () => {
        const realFetch = globalThis.fetch
        const answers = ['file-9', JSON.stringify({ fileId: 'file-10' })]
        globalThis.fetch = (async () => new Response(answers.shift()!, { status: 200 })) as typeof fetch
        try {
            const { el, root, actions } = await mount(crud(), rows)
            for (const expected of ['file-9', 'file-10']) {
                el.showImportDialog = true
                await el.updateComplete
                const input = root.querySelector('.crud-modal input[type="file"]') as HTMLInputElement
                Object.defineProperty(input, 'files', { value: [new File(['a,b'], 'rows.csv')] })
                input.dispatchEvent(new Event('change'))
                for (let i = 0; i < 5; i++) await settle()
                expect(el.showImportDialog).toBe(false)
                expect(actions().at(-1)).toMatchObject({ actionId: 'process-import', parameters: { fileId: expected } })
            }
        } finally {
            globalThis.fetch = realFetch
        }
    })

    it('inside a page that shows the toolbar, the crud does not repeat it', async () => {
        const page = document.createElement('mateu-page') as HTMLElement & { component?: unknown }
        page.component = { metadata: { toolbar: [{ id: 'x' }] } }
        document.body.appendChild(page)
        const { root } = await mount(crud({ title: '', toolbar: [{ id: 'new', actionId: 'new', label: 'New' }] }), rows, {}, page)
        expect(root.querySelector('[data-action-id="new"]')).toBeNull()
    })

    it('standalone it renders the shared content header and a search-only filter bar', async () => {
        const { root } = await mount(crud(), rows, { standalone: true })
        expect(root.querySelector('mateu-content-header')).not.toBeNull()
        expect(root.querySelector('mateu-filter-bar')).not.toBeNull()
        expect(root.querySelector('h2')).toBeNull()
    })
})

describe('two listings on one page keep their search to themselves', () => {
    const typeIn = (root: ParentNode, fieldId: string, value: unknown) =>
        root.querySelector('mateu-filter-bar')!.dispatchEvent(new CustomEvent('value-changed', {
            detail: { fieldId, value }, bubbles: true, composed: true }))

    it('with another listing on the page, a search stays in its own listing', async () => {
        const page = document.createElement('div')
        document.body.appendChild(page)
        const heard: unknown[] = []
        page.addEventListener('value-changed', (e) => heard.push((e as CustomEvent).detail))
        const first = await mount(crud({}, 'artworks'), rows, {}, page)
        const second = await mount(crud({}, 'loans'), rows, {}, page)
        typeIn(first.root, 'searchText', 'gogh')
        // the component around never sees it: it would hand it to the other listing as its state
        expect(heard).toEqual([])
        expect(first.el.state.searchText).toBe('gogh')
        expect(second.el.state.searchText).toBeUndefined()
    })

    it('a listing alone on its page keeps telling the page (unchanged)', async () => {
        const page = document.createElement('div')
        document.body.appendChild(page)
        const heard: unknown[] = []
        page.addEventListener('value-changed', (e) => heard.push((e as CustomEvent).detail))
        const only = await mount(crud(), rows, {}, page)
        typeIn(only.root, 'searchText', 'ana')
        expect(heard).toEqual([{ fieldId: 'searchText', value: 'ana' }])
    })
})

describe('row actions in the shared layouts', () => {
    const actionCols = [
        col('id', { identifier: true }), col('customer'),
        col('state', { dataType: 'status', priority: 1 }),
        col('paid', { dataType: 'bool', priority: 1 }),
        col('owner', { priority: 2 }),
        col('refund', { dataType: 'action', label: 'Refund' }),
        col('more', { dataType: 'actionGroup' }),
    ]
    const actionRows = [{
        id: 'A1', customer: 'Ana', state: { type: 'SUCCESS', message: 'Paid' }, paid: true, owner: { label: 'Marta' },
        more: { actions: [{ methodNameInCrud: 'resend', label: 'Resend' }] },
    }]

    it('list: status, booleans and objects read as text; action buttons run on the row without opening it', async () => {
        const { root, actions } = await mount(crud({ gridLayout: 'list', columns: actionCols }), actionRows)
        const text = root.querySelector('.m-item')!.textContent!
        expect(text).toContain('Paid')
        expect(text).toContain('✓')
        expect(text).toContain('Marta')
        const buttons = Array.from(root.querySelectorAll('.m-item button')) as HTMLButtonElement[]
        expect(buttons.map(b => b.textContent!.trim())).toEqual(['Refund', 'Resend'])
        buttons[0].click()
        buttons[1].click()
        expect(actions().map(a => a.actionId)).toEqual(['action-on-row-refund', 'action-on-row-resend'])
        expect(actions()[0].parameters._clickedRow).toBe(actionRows[0])
    })

    it('list: clicking a row marks it selected', async () => {
        const { el, root } = await mount(crud({ gridLayout: 'list' }), rows)
        ;(root.querySelectorAll('.m-item')[1] as HTMLElement).click()
        await el.updateComplete
        expect(el.state._selectedId).toBe('B2')
        expect(root.querySelectorAll('.m-item')[1].hasAttribute('selected')).toBe(true)
    })

    it('list and cards: a rowRoute opens the record by its route instead of running view', async () => {
        for (const gridLayout of ['list', 'cards']) {
            const { root, events } = await mount(crud({ gridLayout, rowRoute: 'orders/${row.id}' }), rows)
            const item = root.querySelector(gridLayout === 'list' ? '.m-item' : '.crud-card') as HTMLElement
            item.click()
            expect(events.find(e => e.type === 'navigate-to-requested')?.detail.route).toBe('orders/A1')
            expect(events.some(e => e.type === 'action-requested')).toBe(false)
            document.body.innerHTML = ''
        }
    })

    it('cards: the card shows image, title and data, opens the row and runs its action buttons', async () => {
        const cols = [col('photo', { stereotype: 'image' }), ...actionCols]
        const { root, actions } = await mount(crud({ gridLayout: 'cards', columns: cols }), [{ ...actionRows[0], photo: '/p.png' }])
        const card = root.querySelector('.crud-card') as HTMLElement
        expect(card.querySelector('img')?.getAttribute('src')).toBe('/p.png')
        // the photograph is named by the card's title (crawl: every card image read alt="")
        expect(card.querySelector('img')?.getAttribute('alt')).toBe('A1')
        expect(card.querySelector('.crud-card-title')?.textContent).toBe('A1')
        const buttons = Array.from(card.querySelectorAll('button')) as HTMLButtonElement[]
        buttons[1].click()
        expect(actions().at(-1).actionId).toBe('action-on-row-resend')
        ;(card.querySelector('.crud-card-title') as HTMLElement).click()
        expect(actions().at(-1)).toMatchObject({ actionId: 'view', parameters: { id: 'A1' } })
    })

    it('list and cards read a @Lookup column by its label', async () => {
        const lookupCols = [col('name'), col('teamId', { labelPath: 'teamId-label' })]
        for (const gridLayout of ['list', 'cards']) {
            const { root } = await mount(crud({ gridLayout, columns: lookupCols }), [{ name: 'Ana', teamId: 'team#2', 'teamId-label': 'Billing' }])
            expect(root.textContent, gridLayout).toContain('Billing')
            expect(root.textContent, gridLayout).not.toContain('team#2')
        }
    })

    it('cards on a selector: clicking a card selects the row', async () => {
        const cols = [col('id', { identifier: true }), col('customer'), col('select', { dataType: 'action' })]
        const { root, actions } = await mount(crud({ gridLayout: 'cards', columns: cols }), rows)
        ;(root.querySelector('.crud-card') as HTMLElement).click()
        expect(actions().at(-1)).toMatchObject({ actionId: 'action-on-row-select', parameters: { _clickedRow: rows[0] } })
    })

    it('cards with a content height scroll inside a box of that height', async () => {
        const { root } = await mount(crud({ gridLayout: 'cards', contentHeight: '20rem' }), rows)
        expect((root.querySelector('.m-scroll') as HTMLElement).style.height).toBe('20rem')
    })

    it('master/detail: picking a row in the rail shows its fields in the detail pane', async () => {
        const { el, root } = await mount(crud({ gridLayout: 'masterDetail' }), rows)
        expect(root.textContent).toContain('Select a row')
        ;(root.querySelectorAll('.m-item')[1] as HTMLElement).click()
        await el.updateComplete
        const detail = root.querySelector('.m-formlayout')!
        expect(detail.textContent).toContain('Bob')
        expect(detail.textContent).toContain('CUSTOMER')
    })

    it('master/detail: an empty listing shows the empty state in the rail', async () => {
        const { root } = await mount(crud({ gridLayout: 'masterDetail' }), [])
        expect(root.querySelector('.mateu-empty-state')).not.toBeNull()
    })

    it('tree: a navigable tree gets a View button per row, a selector a Select button', async () => {
        const cols = [col('name', { actionId: 'view', identifier: true }), col('select', { dataType: 'action' })]
        const tree = [{ name: 'Root', children: [{ name: 'Leaf', children: [] }] }]
        const { el, root, actions } = await mount(crud({ gridLayout: 'tree', columns: cols }), tree)
        const trs = Array.from(root.querySelectorAll('tbody tr')) as HTMLElement[]
        expect(trs).toHaveLength(2)
        const [select, view] = Array.from(trs[1].querySelectorAll('button')) as HTMLButtonElement[]
        select.click()
        expect(actions().at(-1)).toMatchObject({ actionId: 'action-on-row-select', parameters: { _clickedRow: { name: 'Leaf' } } })
        view.click()
        expect(actions().at(-1)).toMatchObject({ actionId: 'view', parameters: { name: 'Leaf' } })
        trs[0].click()
        await el.updateComplete
        expect(el.state._selectedId).toBe('Root')
        expect(root.querySelector('tbody tr')!.classList.contains('selected')).toBe(true)
    })

    it('tree: a navigation tree is a treegrid — collapse, arrows, Enter opens, groups that do not open only toggle', async () => {
        const cols = [col('title', { actionId: 'view', label: '' })]
        const tree = [
            { id: 'eu', title: 'Europe', viewable: false, children: [{ id: 'es', title: 'Spain', children: [] }] },
            { id: 'am', title: 'Americas', viewable: false, children: [{ id: 'mx', title: 'Mexico', children: [] }] },
        ]
        const { el, root, actions } = await mount(crud({ gridLayout: 'tree', columns: cols, title: '4 items' }), tree)
        const table = root.querySelector('table[role="treegrid"]')!
        expect(table.getAttribute('aria-label')).toBe('4 items')
        expect(root.querySelector('thead')).toBeNull()
        let trs = Array.from(root.querySelectorAll('tbody tr')) as HTMLElement[]
        expect(trs.map(t => t.getAttribute('aria-level'))).toEqual(['1', '2', '1', '2'])
        expect(trs[0].getAttribute('aria-expanded')).toBe('true')
        expect(trs.filter(t => t.tabIndex === 0)).toHaveLength(1)
        // no View cell in a headless tree
        expect(trs[1].querySelectorAll('button')).toHaveLength(0)
        // a group that does not open: a click collapses it, nothing is sent
        trs[0].click()
        await el.updateComplete
        trs = Array.from(root.querySelectorAll('tbody tr')) as HTMLElement[]
        expect(trs).toHaveLength(3)
        expect(trs[0].getAttribute('aria-expanded')).toBe('false')
        expect(actions().filter((a: any) => a.actionId === 'view')).toHaveLength(0)
        // Right expands it again, Down moves to Spain, Enter opens Spain
        trs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
        await el.updateComplete
        trs = Array.from(root.querySelectorAll('tbody tr')) as HTMLElement[]
        expect(trs).toHaveLength(4)
        trs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        expect(actions().at(-1)).toMatchObject({ actionId: 'view', parameters: { id: 'es' } })
        await el.updateComplete
        expect(el.state._selectedId).toBe('es')
        expect(root.querySelector('tr[aria-selected="true"]')!.textContent).toContain('Spain')
    })

    it('tree: rows that open by ROUTE — the row whose route is the page is the open one, a click navigates', async () => {
        history.replaceState(null, '', '/places/es')
        const cols = [col('name', { label: 'Place', identifier: true })]
        const tree = [{ id: 'eu', name: 'Europe', viewable: false, children: [{ id: 'es', name: 'Spain', children: [] }, { id: 'fr', name: 'France', children: [] }] }]
        const { root, events } = await mount(crud({ gridLayout: 'tree', columns: cols, rowRoute: 'places/${row.id}' }), tree)
        expect(root.querySelector('tr[aria-selected="true"]')!.textContent).toContain('Spain')
        const france = Array.from(root.querySelectorAll('tbody tr')).find(t => t.textContent!.includes('France')) as HTMLElement
        france.click()
        expect(events.some(e => e.type === 'route-changed' || e.type === 'navigate-to-requested')).toBe(true)
    })

    it('list: a navigation list with a blank-labelled caption shows the value alone, marks the open row', async () => {
        const cols = [col('title', { actionId: 'view', label: '', priority: 1 }), col('caption', { label: '', priority: 2 })]
        const list = [{ id: 'h1', title: 'Mirador Palace', caption: 'Palma' }, { id: 'h2', title: 'Mirador Plaza', caption: 'Madrid' }]
        const { root } = await mount(crud({ gridLayout: 'list', columns: cols }), list, { state: { _selectedId: 'h2' } })
        const items = Array.from(root.querySelectorAll('.m-item')) as HTMLElement[]
        expect(items[0].textContent).toContain('Palma')
        expect(items[0].textContent).not.toContain(': Palma')
        expect(items[1].getAttribute('aria-current')).toBe('true')
        expect(items[0].hasAttribute('aria-current')).toBe(false)
    })

    it('tree: an empty tree shows the empty state', async () => {
        const { root } = await mount(crud({ gridLayout: 'tree' }), [])
        expect(root.querySelector('.mateu-empty-state')).not.toBeNull()
    })

    it('a renderer with its own tree grid renders the tree', async () => {
        const renderer = new TestRenderer() as unknown as ComponentRenderer & Record<string, unknown>
        let received: any
        renderer.renderTreeComponent = ((_c: unknown, opts: unknown) => { received = opts; return 'OWN-TREE' }) as never
        componentRenderer.set(renderer)
        try {
            const { root } = await mount(crud({ gridLayout: 'tree' }), rows)
            expect(root.textContent).toContain('OWN-TREE')
            expect(received).toMatchObject({ idField: 'id', navigable: false, rows })
        } finally {
            componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer)
        }
    })
})

describe('listings fed by an external endpoint', () => {
    const external = (over: Record<string, unknown> = {}) => crud({
        gridLayout: 'list', pageSize: 2,
        filters: [{ fieldId: 'customer', dataType: 'string' }],
        rowsSource: { url: 'https://api.test/orders' }, ...over,
    })
    const remote = [
        { id: 'A1', customer: 'Ana' }, { id: 'B2', customer: 'Bob' }, { id: 'C3', customer: 'Carla' },
    ]

    it('fetches on mount, pages the whole collection here and identifies rows by their id', async () => {
        registerExternalJsonMock(() => remote)
        const { el, root, actions } = await mount(external(), undefined)
        await settle()
        await el.updateComplete
        expect(actions().filter(a => a.actionId === 'search')).toHaveLength(0)
        const page = el.data.crud.page
        expect(page.totalElements).toBe(3)
        expect(page.content.map((r: any) => r._rowNumber)).toEqual(['A1', 'B2'])
        expect(root.querySelectorAll('.m-item')).toHaveLength(2)
    })

    it('a column under a group header keeps its value: the rows carry the grouped fields too', async () => {
        registerExternalJsonMock(() => remote)
        const column = (id: string) => ({ type: 'ClientSide', id, metadata: { type: 'GridColumn', id, label: id } })
        const group = { type: 'ClientSide', metadata: { type: 'GridGroupColumn', label: 'Who', columns: [column('customer')] } }
        const { el } = await mount(external({ columns: [column('id'), group] }), undefined)
        await settle()
        await el.updateComplete
        expect(el.data.crud.page.content.map((r: any) => r.customer)).toEqual(['Ana', 'Bob'])
    })

    it.each([[false], [true]])('the page the user went to survives the page around it drawing again with its own state, which has no page (listing drawn in between: %s)', async (drawnBetween) => {
        registerExternalJsonMock(() => remote)
        const pageState = {}
        const { el } = await mount(external(), undefined, { state: pageState })
        await settle()
        el.pageChanged(new CustomEvent('page-changed', { detail: { page: 1 } }))
        // the page around it draws again: it binds ITS state, with no page in it
        if (drawnBetween) await el.updateComplete
        el.state = pageState
        await settle()
        await el.updateComplete
        expect(el.state.page).toBe(1)
        expect(el.data.crud.page.content.map((r: any) => r._rowNumber)).toEqual(['C3'])
    })

    const many = Array.from({ length: 6 }, (_, i) => ({ id: 'R' + (i + 1), customer: 'Name ' + (i + 1) }))
    const shown = (el: any) => el.data.crud.page.content.map((r: any) => r._rowNumber)
    const toPage = async (el: any, page: number) => {
        el.pageChanged(new CustomEvent('page-changed', { detail: { page } }))
        await settle()
        await el.updateComplete
        expect(el.state.page).toBe(page)
    }

    it.each([[false], [true]])('back at the URL without a page, the page around drawing again does not bring the old page (rows on their way: %s)', async (onTheirWay) => {
        registerExternalJsonMock(() => many)
        const pageState = {}
        const { el } = await mount(external(), undefined, { state: pageState })
        await settle()
        await toPage(el, 2)
        expect(shown(el)).toEqual(['R5', 'R6'])
        history.replaceState(null, '', '/orders')
        el.component = external() as never
        await el.updateComplete
        if (!onTheirWay) await settle()
        el.state = pageState
        await settle()
        await el.updateComplete
        expect(el.state.page).toBe(0)
        expect(shown(el)).toEqual(['R1', 'R2'])
    })

    it.each([[false], [true]])('another listing drawn by the same element starts at its first page (rows on their way: %s)', async (onTheirWay) => {
        registerExternalJsonMock(({ url }) => url.includes('invoices') ? remote : many)
        const pageState = {}
        const { el } = await mount(external(), undefined, { state: pageState })
        await settle()
        await toPage(el, 2)
        history.replaceState(null, '', '/invoices')
        el.component = external({ rowsSource: { url: 'https://api.test/invoices' } }) as never
        await el.updateComplete
        if (!onTheirWay) await settle()
        el.state = pageState
        await settle()
        await el.updateComplete
        expect(el.state.page).toBe(0)
        expect(shown(el)).toEqual(['A1', 'B2'])
    })

    it('opened at a linked page, the page around drawing again keeps that page', async () => {
        history.replaceState(null, '', '/orders?page=1')
        registerExternalJsonMock(() => many)
        const pageState = {}
        const { el } = await mount(external(), undefined, { state: pageState })
        el.state = pageState
        await settle()
        await el.updateComplete
        expect(el.state.page).toBe(1)
        expect(shown(el)).toEqual(['R3', 'R4'])
    })

    it('a slow answer to an EARLIER search does not overwrite the rows of the latest one', async () => {
        // type "ma", then "madrid": the broader search is the slower one, and its answer — landing
        // last — used to replace the rows of the search the box still shows
        const pending: Record<string, (rows: unknown) => void> = {}
        registerExternalJsonMock(({ url }) => new Promise((resolve) => { pending[new URL(url).searchParams.get('q') ?? ''] = resolve }))
        setRestSourceCatalogue([{ name: 'orders', source: { url: 'https://api.test/orders?q=${state.searchText}', itemsPath: 'items' }, totalPath: 'total' } as never])
        const { el } = await mount(external({ rowsSource: { ref: 'orders' } }), undefined)
        await settle()
        el.state = { ...el.state, searchText: 'ma' }
        el.search()
        await settle()
        el.state = { ...el.state, searchText: 'madrid' }
        el.search()
        await settle()
        expect(Object.keys(pending)).toEqual(expect.arrayContaining(['ma', 'madrid']))
        pending['madrid']({ items: [{ id: 'M1', customer: 'Madrid SA' }], total: 1 })
        await settle()
        pending['ma']({ items: [{ id: 'X1', customer: 'Mallorca SL' }, { id: 'X2', customer: 'Malaga SL' }], total: 2 })
        await settle()
        expect(el.data.crud.page.content.map((r: any) => r.id)).toEqual(['M1'])
        expect(el.data.crud.page.totalElements).toBe(1)
    })

    it('search() filters the fetched rows here, since the endpoint cannot', async () => {
        registerExternalJsonMock(() => remote)
        const { el } = await mount(external(), undefined)
        await settle()
        el.state = { ...el.state, customer: 'carla' }
        el.search()
        await settle()
        expect(el.data.crud.page.content.map((r: any) => r.id)).toEqual(['C3'])
        expect(el.data.crud.page.totalElements).toBe(1)
    })

    it('a source that declares its total paged server-side: its page and total are taken as they come', async () => {
        registerExternalJsonMock(() => ({ items: remote, total: 42 }))
        setRestSourceCatalogue([{ name: 'orders', source: { url: 'https://api.test/orders', itemsPath: 'items' }, totalPath: 'total' } as never])
        const { el } = await mount(external({ rowsSource: { ref: 'orders' } }), undefined)
        await settle()
        expect(el.data.crud.page.totalElements).toBe(42)
        expect(el.data.crud.page.content).toHaveLength(3)
    })

    it('a proxied source asks the server through __restfetch__ and shapes its answer', async () => {
        const { el, actions } = await mount(external({ rowsSource: { url: 'https://api.test/orders', proxy: true } }), undefined)
        const ask = actions().find(a => a.actionId === '__restfetch__')
        expect(ask.parameters).toEqual({ _sourceKind: 'rows', _sourceId: 'crud' })
        ask.callback({ appData: { _restfetch: [{ id: 'Z9', customer: 'Zoe' }] } })
        await settle()
        expect(el.data.crud.page.content[0]).toMatchObject({ id: 'Z9', customer: 'Zoe', _rowNumber: 'Z9' })
    })

    it('a proxied catalogue source is asked through the platform interceptor, which may answer it itself', async () => {
        const { registerRestSourceInterceptor } = await import('@infra/http/restInterceptor')
        setRestSourceCatalogue([{ name: 'orders', source: { url: 'https://api.test/orders', proxy: true } } as never])
        const seen: unknown[] = []
        registerRestSourceInterceptor(async (call) => { seen.push(call); return [{ id: 'L1', customer: 'Local' }] })
        try {
            const { el, actions } = await mount(external({ rowsSource: { ref: 'orders' } }), undefined)
            await settle()
            expect(actions().find(a => a.actionId === '__restfetch__')).toBeUndefined()
            expect(seen[0]).toMatchObject({ ref: 'orders', method: 'GET', proxied: true })
            expect(el.data.crud.page.content[0]).toMatchObject({ id: 'L1', customer: 'Local' })
        } finally {
            registerRestSourceInterceptor(null)
        }
    })

    it('a tree keeps each row\'s children (not a column) and draws them under their parent', async () => {
        registerExternalJsonMock(() => [
            { id: 'A1', customer: 'Ana', children: [{ id: 'A1.1', customer: 'Child', children: [] }] },
        ])
        const { el, root } = await mount(external({ gridLayout: 'tree', filters: [] }), undefined)
        await settle()
        await el.updateComplete
        expect(el.data.crud.page.content[0].children).toEqual([{ id: 'A1.1', customer: 'Child', children: [] }])
        expect(root.textContent).toContain('Child')
    })

    // The listing whose (first) load failed said nothing at all: a 404 or a 401 left an empty grid
    // and a console warning. The user is told, with what the service said when it said something.
    it('a failed fetch is told to the user, with the service\'s own message', async () => {
        const toasts: { text?: string; variant?: string }[] = []
        setNotifier({ show: (m: any) => { toasts.push(m) } } as never)
        registerExternalJsonMock(() => { throw new ExternalRestError(404, 'No such vault') })
        await mount(external(), undefined)
        await settle()
        expect(toasts.map(t => [t.text, t.variant])).toContainEqual(['No such vault', 'error'])
    })

    it('a failed proxied fetch is told too, never shown as an empty listing that loaded', async () => {
        const toasts: { text?: string; variant?: string }[] = []
        setNotifier({ show: (m: any) => { toasts.push(m) } } as never)
        const { el, actions } = await mount(external({ rowsSource: { url: 'https://api.test/orders', proxy: true } }), undefined)
        actions().find(a => a.actionId === '__restfetch__')
            .callback({ appData: { _restfetchError: { status: 401, detail: 'Sign in first' } } })
        await settle()
        expect(toasts.map(t => t.text)).toContain('Sign in first')
        expect(el.data?.crud?.page).toBeUndefined()
    })

    it('rows fetched here survive the parent pushing down empty data', async () => {
        registerExternalJsonMock(() => remote)
        const { el } = await mount(external(), undefined)
        await settle()
        el.data = {}
        await el.updateComplete
        expect(el.data.crud.page.content).toHaveLength(2)
    })
})

describe('column personalisation', () => {
    it('offers the chooser when some column can be hidden, and applies the stored prefs', async () => {
        writeColumnPrefs('/orders', { hidden: ['customer'], order: [] })
        const { el, root } = await mount(crud({ gridLayout: 'cards' }), rows)
        expect(root.querySelector('mateu-column-chooser')).not.toBeNull()
        expect(root.querySelector('.crud-card')!.textContent).toContain('PAID')
        expect(root.querySelector('.crud-card')!.textContent).not.toContain('CUSTOMER')
        writeColumnPrefs('/orders', { hidden: [], order: [] })
        root.querySelector('mateu-column-chooser')!.dispatchEvent(new CustomEvent('column-prefs-changed', { bubbles: true, composed: true }))
        await el.updateComplete
        expect(root.querySelector('.crud-card')!.textContent).toContain('CUSTOMER')
    })

    it('no chooser when every column is protected', async () => {
        const { root } = await mount(crud({ columns: [col('id', { identifier: true })] }), rows)
        expect(root.querySelector('mateu-column-chooser')).toBeNull()
    })
})

describe('filling the window', () => {
    const boxOf = async (metadata: ReturnType<typeof crud>, content: typeof rows) => {
        const { el, root } = await mount(metadata, content)
        el.requestUpdate()
        await el.updateComplete
        await el.updateComplete
        return { el, box: root.querySelector('[data-crud-box]') as HTMLElement }
    }
    const left = () => `${window.innerHeight - 16}px`
    const many = Array.from({ length: 61 }, (_, i) => ({ ...rows[0], id: `row-${i}` })) as typeof rows

    it('a listing with a few rows ends where they end: the window is only its limit', async () => {
        const { el, box } = await boxOf(crud(), rows)
        expect((el as any).fitsRows()).toBe(true)
        expect(box.style.height).toBe('')
        expect(box.style.maxHeight).toBe(left())
    })

    it('a long page, or a listing that scrolls without end, takes the height left in the window', async () => {
        expect((await boxOf(crud(), many)).box.style.height).toBe(left())
        expect((await boxOf(crud({ infiniteScrolling: true }), rows)).box.style.height).toBe(left())
    })

    it('inside a drawer the listing is bounded by the overlay, not the window', async () => {
        const drawer = document.createElement('mateu-drawer')
        document.body.appendChild(drawer)
        const host = document.createElement('div')
        drawer.appendChild(host)
        const { el, root } = await mount(crud(), rows, {}, host)
        el.requestUpdate()
        await el.updateComplete
        expect((root.querySelector('[data-crud-box]') as HTMLElement).style.height).toBe('')
    })
})

/** A list embedded in a record (`@Subresource`) is one piece of that page. */
describe('mateu-table-crud embedded in a record', () => {
    afterEach(() => { document.body.innerHTML = '' })

    const embedded = () => {
        const host = document.createElement('div') as HTMLElement & { component?: unknown }
        host.component = { route: '/_subresource/Order/lines?_embeddedMediator=1' }
        document.body.appendChild(host)
        return host
    }
    const trail = { _trail: [{ route: '/orders', label: 'Orders', kind: 'collection' }, { route: '/orders/7', label: 'Order 7', kind: 'record' }] }

    it('takes the height of its rows, up to the window, and needs no pager for one page', async () => {
        const alone = await mount(crud(), rows)
        expect(alone.root.querySelector('mateu-pagination')).not.toBeNull()
        const { el, root } = await mount(crud(), rows, {}, embedded())
        expect((el as any).growsWithRows()).toBe(true)
        expect((root.querySelector('[data-crud-box]') as HTMLElement).style.height).toBe('')
        expect(root.querySelector('mateu-pagination')).toBeNull()
    })

    it('leaves the trail to the record', async () => {
        const alone = await mount(crud(), rows)
        alone.el.data = { ...alone.el.data, ...trail } as never
        await alone.el.updateComplete
        expect(alone.root.querySelector('.breadcrumbs-bar')).not.toBeNull()
        const { el, root } = await mount(crud(), rows, {}, embedded())
        el.data = { ...el.data, ...trail } as never
        await el.updateComplete
        expect(root.querySelector('.breadcrumbs-bar')).toBeNull()
    })
})

describe('a loaded column answering stale asks for the rows again (small 10)', () => {
    it('keeps the page, the size and the selection: it is not a new search', async () => {
        const { LISTING_RELOAD_EVENT } = await import('./deferredColumns.ts')
        const { el, actions } = await mount(crud(), rows)
        el.state = { ...el.state, page: 2, size: 10, crud_selected_items: [rows[1]] }
        await el.updateComplete
        const before = actions().length
        el.dispatchEvent(new CustomEvent(LISTING_RELOAD_EVENT, { bubbles: true, composed: true }))
        const asked = actions().slice(before)
        expect(asked).toHaveLength(1)
        expect(asked[0].actionId).toBe('search')
        expect(asked[0].parameters._searchState).toMatchObject({ page: 2, size: 10 })
        expect(el.state.crud_selected_items).toEqual([rows[1]])
        expect(el.state.page).toBe(2)
    })
})
