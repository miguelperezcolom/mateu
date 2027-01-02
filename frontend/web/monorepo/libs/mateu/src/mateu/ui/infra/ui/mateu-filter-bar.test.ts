// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import './mateu-filter-bar'
import type { MateuFilterBar } from './mateu-filter-bar'
import { saveView, setDefaultView, listSavedViews } from '../savedViewsStore.ts'
import { clearColumnPrefs, readColumnPrefs, writeColumnPrefs } from '../columnPrefsStore.ts'

/**
 * The smart search bar every listing renders (Vaadin and the other web shells share it). Its wire
 * contract with mateu-table-crud: `value-changed` {fieldId, value} per condition, `search-requested`
 * to run the search, `filter-reset-requested` {fieldIds} on «Clear filters». These tests drive it
 * the way a user does — type + Enter, open the panel, pick, remove a chip — and assert the events.
 */
describe('mateu-filter-bar (smart search)', () => {
    type Ev = { type: string, detail: any }
    let events: Ev[]

    const FILTERS = [
        { fieldId: 'status', label: 'Status', dataType: 'string', options: [{ value: 'OPEN', label: 'Open' }, { value: 'CLOSED', label: 'Closed' }] },
        { fieldId: 'vip', label: 'VIP', dataType: 'bool' },
        { fieldId: 'paid', label: 'Paid', dataType: 'boolean' },
        { fieldId: 'arrival', label: 'Arrival', dataType: 'date', stereotype: 'dateRange' },
        { fieldId: 'rooms', label: 'Rooms', dataType: 'integer' },
        { fieldId: 'name', label: 'Name', dataType: 'string' },
        { fieldId: 'kind', label: 'Kind', dataType: 'string', stereotype: 'multiSelect', options: [{ value: 'A', label: 'Alpha' }, { value: 'B', label: 'Beta' }] },
        { fieldId: 'hotel', label: 'Hotel', dataType: 'string', readOnly: true },
    ]

    const mount = async (state: Record<string, unknown> = {}, metadata: Record<string, unknown> = {}) => {
        const bar = document.createElement('mateu-filter-bar') as MateuFilterBar
        bar.metadata = { type: 'Crud', filters: FILTERS, ...metadata } as never
        bar.state = state
        for (const type of ['value-changed', 'search-requested', 'filter-reset-requested', 'column-prefs-changed']) {
            bar.addEventListener(type, (e) => events.push({ type, detail: (e as CustomEvent).detail }))
        }
        document.body.appendChild(bar)
        await bar.updateComplete
        return bar
    }
    const $ = (bar: MateuFilterBar, sel: string) => bar.shadowRoot!.querySelector(sel) as HTMLElement
    const $$ = (bar: MateuFilterBar, sel: string) => Array.from(bar.shadowRoot!.querySelectorAll(sel)) as HTMLElement[]
    const openPanel = async (bar: MateuFilterBar) => { $(bar, '.bar').click(); await bar.updateComplete }
    const pickFilter = async (bar: MateuFilterBar, label: string) => {
        await openPanel(bar)
        $$(bar, '.panel-row').find(r => r.textContent!.trim().startsWith(label))!.click()
        await bar.updateComplete
    }
    const pickRow = async (bar: MateuFilterBar, text: string) => {
        $$(bar, '.panel-row').find(r => r.textContent!.replace(/\s+/g, ' ').trim() === text)!.click()
        await bar.updateComplete
    }
    const chips = (bar: MateuFilterBar) => $$(bar, '.chip:not(.chip-scope)').map(c => c.textContent!.replace(/\s+/g, ' ').replace('✕', '').trim())

    beforeEach(() => { events = []; localStorage.clear() })
    afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })

    it('Enter commits the typed text as a keyword chip and searches', async () => {
        const bar = await mount()
        const input = $(bar, 'input.free-text') as HTMLInputElement
        input.value = 'ocean'
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
        await bar.updateComplete
        expect(events).toEqual([
            { type: 'value-changed', detail: { fieldId: 'searchText', value: 'ocean' } },
            { type: 'search-requested', detail: {} },
        ])
        expect(chips(bar)).toEqual(['Text: ocean'])
        expect(input.value).toBe('')
    })

    it('removing the keyword chip clears it to "" and searches again', async () => {
        const bar = await mount({ searchText: 'ocean' })
        $(bar, '.chip-remove').click()
        expect(events).toEqual([
            { type: 'value-changed', detail: { fieldId: 'searchText', value: '' } },
            { type: 'search-requested', detail: {} },
        ])
    })

    it('the panel lists only the user-settable filters; a read-only one is the listing scope, shown but not removable', async () => {
        const bar = await mount({ hotel: 'H1' })
        await openPanel(bar)
        const rows = $$(bar, '.panel-row').map(r => r.textContent!.trim())
        expect(rows).not.toContain('Hotel')
        expect(rows).toContain('Status')
        const scope = $(bar, '.chip-scope')
        expect(scope.textContent).toContain('H1')
        expect(scope.querySelector('.chip-remove')).toBeNull()
    })

    it('a select filter applies the picked option and shows its label on the chip', async () => {
        const bar = await mount()
        await pickFilter(bar, 'Status')
        await pickRow(bar, 'Closed')
        expect(events).toEqual([
            { type: 'value-changed', detail: { fieldId: 'status', value: 'CLOSED' } },
            { type: 'search-requested', detail: {} },
        ])
        expect(chips(bar)).toEqual(['Status: Closed'])
    })

    it('a boolean filter offers Yes/No for BOTH the Java "bool" and the .NET "boolean" dataType', async () => {
        for (const label of ['VIP', 'Paid']) {
            events = []
            document.body.innerHTML = ''
            const bar = await mount()
            await pickFilter(bar, label)
            expect($$(bar, '.panel-row').map(r => r.textContent!.trim())).toEqual(expect.arrayContaining(['Yes', 'No']))
            expect($(bar, '.panel-input-row')).toBeNull() // not a text input
            await pickRow(bar, 'No')
            expect(events[0].detail.value).toBe(false)
        }
    })

    it('a numeric filter applies a NUMBER, a text one a string; an empty input applies nothing', async () => {
        const bar = await mount()
        await pickFilter(bar, 'Rooms')
        const input = $(bar, '.panel-input-row input') as HTMLInputElement
        expect(input.inputMode).toBe('decimal')
        expect(bar.shadowRoot!.activeElement, 'what is typed next is its value').toBe(input)
        input.value = 'x'
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
        expect([input.getAttribute('aria-invalid'), events.length]).toEqual(['true', 0])
        input.value = ''
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
        expect(events).toEqual([])
        input.value = '3'
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
        expect(events[0]).toEqual({ type: 'value-changed', detail: { fieldId: 'rooms', value: 3 } })
        events = []
        await pickFilter(bar, 'Rooms')
        const again = $(bar, '.panel-input-row input') as HTMLInputElement
        again.value = '12,5'
        again.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
        expect(events[0].detail.value).toBe(12.5)

        events = []
        await pickFilter(bar, 'Name')
        const text = $(bar, '.panel-input-row input') as HTMLInputElement
        text.value = 'Ada'
        ;($(bar, '.apply-button') as HTMLButtonElement).click()
        expect(events[0]).toEqual({ type: 'value-changed', detail: { fieldId: 'name', value: 'Ada' } })
    })

    it('a range filter commits both bounds to <id>_from / <id>_to', async () => {
        const bar = await mount()
        await pickFilter(bar, 'Arrival')
        ;($(bar, 'input.range-from') as HTMLInputElement).value = '2026-01-01'
        ;($(bar, 'input.range-to') as HTMLInputElement).value = ''
        ;($(bar, '.apply-button') as HTMLButtonElement).click()
        await bar.updateComplete
        expect(events).toEqual([
            { type: 'value-changed', detail: { fieldId: 'arrival_from', value: '2026-01-01' } },
            { type: 'value-changed', detail: { fieldId: 'arrival_to', value: undefined } },
            { type: 'search-requested', detail: {} },
        ])
        expect(chips(bar)).toEqual(['Arrival: ≥ 2026-01-01'])
    })

    it('removing a range chip clears BOTH keys', async () => {
        const bar = await mount({ arrival_from: '2026-01-01', arrival_to: '2026-02-01' })
        expect(chips(bar)).toEqual(['Arrival: 2026-01-01 – 2026-02-01'])
        $(bar, '.chip-remove').click()
        expect(events).toEqual([
            { type: 'value-changed', detail: { fieldId: 'arrival_from', value: undefined } },
            { type: 'value-changed', detail: { fieldId: 'arrival_to', value: undefined } },
            { type: 'search-requested', detail: {} },
        ])
    })

    it('a multi-select toggles values, searches each time and keeps the panel open', async () => {
        const bar = await mount()
        await pickFilter(bar, 'Kind')
        await pickRow(bar, 'Alpha')
        await pickRow(bar, 'Beta')
        expect(events.filter(e => e.type === 'value-changed').map(e => e.detail.value)).toEqual([['A'], ['A', 'B']])
        expect(events.filter(e => e.type === 'search-requested')).toHaveLength(2)
        expect($(bar, '.panel')).not.toBeNull()
        await pickRow(bar, '✓ Alpha')
        expect(events.at(-2)!.detail.value).toEqual(['B'])
    })

    it('a boolean restored from the URL (the text "true") reads as Yes, not "true"', async () => {
        const bar = await mount({ vip: 'true', paid: 'false' })
        expect(chips(bar)).toEqual(['VIP: Yes', 'Paid: No'])
    })

    it('a multi-select restored from the URL as a comma-joined string reads as its values', async () => {
        const bar = await mount({ kind: 'A,B' })
        expect(chips(bar)).toEqual(['Kind: Alpha, Beta'])
    })

    it('«Clear filters» resets every key (range bounds and the id set included) and searches', async () => {
        const bar = await mount({ status: 'OPEN' })
        await openPanel(bar)
        await pickRow(bar, 'Clear filters')
        const reset = events.find(e => e.type === 'filter-reset-requested')!
        expect(reset.detail.fieldIds).toEqual(expect.arrayContaining(['status', 'vip', 'arrival_from', 'arrival_to', 'ids']))
        expect(reset.detail.fieldIds).not.toContain('arrival')
        expect(events.at(-1)!.type).toBe('search-requested')
        expect(chips(bar)).toEqual([])
    })

    it('a listing that is not searchable has no free-text field', async () => {
        const bar = await mount({}, { searchable: false })
        expect($(bar, 'input.free-text')).toBeNull()
    })

    it('saved views: a named snapshot is saved for this path and applying it replaces the conditions', async () => {
        const bar = await mount({ status: 'OPEN', arrival_from: '2026-01-01' })
        ;($(bar, '.views-button') as HTMLButtonElement).click()
        await bar.updateComplete
        const name = $(bar, 'input.view-name-input') as HTMLInputElement
        name.value = 'Open from Jan'
        name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
        expect(listSavedViews(window.location.pathname)).toEqual([
            { name: 'Open from Jan', values: { status: 'OPEN', arrival_from: '2026-01-01' } },
        ])
        await bar.updateComplete
        // saved: the panel closes and the views button names the view the listing is showing
        expect(bar.shadowRoot!.querySelector('.views-panel')).toBeNull()
        expect($(bar, '.views-button-name').textContent).toBe('Open from Jan')
        expect($(bar, '.views-button').getAttribute('aria-label')).toContain('Open from Jan')
        ;($(bar, '.views-button') as HTMLButtonElement).click()
        await bar.updateComplete
        expect($(bar, '.view-row').getAttribute('aria-current')).toBe('true')
        expect($(bar, '.view-check').textContent).toBe('✓')
        events = []
        ;(bar.shadowRoot!.querySelector('.view-name') as HTMLElement).click()
        expect(events[0].type).toBe('filter-reset-requested')
        expect(events.filter(e => e.type === 'value-changed').map(e => e.detail))
            .toEqual([{ fieldId: 'status', value: 'OPEN' }, { fieldId: 'arrival_from', value: '2026-01-01' }])
        expect(events.at(-1)!.type).toBe('search-requested')
    })

    it('saved views keep the layout (sort, columns, page size) and can be renamed', async () => {
        const scope = window.location.pathname
        writeColumnPrefs(scope, { order: ['total'], hidden: ['notes'] })
        const bar = await mount({ status: 'OPEN', sort: [{ fieldId: 'total', direction: 'descending' }], size: 50 }, { pageSize: 10 })
        ;($(bar, '.views-button') as HTMLButtonElement).click()
        await bar.updateComplete
        const name = $(bar, 'input.view-name-input') as HTMLInputElement
        name.value = 'Big'
        name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
        expect(listSavedViews(scope)[0].values).toEqual({
            status: 'OPEN', _sort: ['total:descending'], _columnOrder: ['total'], _hiddenColumns: ['notes'], _pageSize: 50,
        })
        // another layout now; applying the view brings its own back
        clearColumnPrefs(scope)
        bar.state = { status: 'OPEN' }
        await bar.updateComplete
        ;($(bar, '.views-button') as HTMLButtonElement).click()
        await bar.updateComplete
        events = []
        ;(bar.shadowRoot!.querySelector('.view-name') as HTMLElement).click()
        const changes = events.filter(e => e.type === 'value-changed').map(e => e.detail)
        expect(changes).toContainEqual({ fieldId: 'sort', value: [{ fieldId: 'total', direction: 'descending', field: 'total' }] })
        expect(changes).toContainEqual({ fieldId: 'size', value: 50 })
        expect(readColumnPrefs(scope)).toEqual({ order: ['total'], hidden: ['notes'] })
        expect(events.some(e => e.type === 'column-prefs-changed')).toBe(true)
        // rename: the pencil turns the name into an input; Enter keeps the values under the new name
        ;($(bar, '.views-button') as HTMLButtonElement).click()
        await bar.updateComplete
        ;($(bar, '.view-rename') as HTMLButtonElement).click()
        await bar.updateComplete
        const rename = $(bar, 'input.view-rename-input') as HTMLInputElement
        rename.value = 'Big orders'
        rename.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
        expect(listSavedViews(scope).map(v => v.name)).toEqual(['Big orders'])
    })

    it('saved views: no view is named on the button while the conditions are not one of them', async () => {
        saveView(window.location.pathname, { name: 'Closed', values: { status: 'CLOSED' } })
        const bar = await mount({ status: 'OPEN' })
        expect(bar.shadowRoot!.querySelector('.views-button-name')).toBeNull()
        ;($(bar, '.views-button') as HTMLButtonElement).click()
        await bar.updateComplete
        expect($(bar, '.view-row').getAttribute('aria-current')).toBe('false')
    })

    it('the saved-view star is a named toggle drawn from the icon set (W-V-GLYPHS)', async () => {
        saveView(window.location.pathname, { name: 'mine', values: { status: 'CLOSED' } })
        setDefaultView(window.location.pathname, 'mine')
        const bar = await mount({ status: 'OPEN' })
        ;($(bar, '.views-button') as HTMLButtonElement).click()
        await bar.updateComplete
        const star = $(bar, '.view-star')
        expect(star.getAttribute('aria-pressed')).toBe('true')
        expect(star.getAttribute('aria-label')).toBeTruthy()
        expect(star.querySelector('[data-icon="vaadin:star"]')).toBeTruthy()
        expect($(bar, '.views-panel').textContent).not.toMatch(/[★✕]/u)
    })

    it('the bar does not apply the default saved view itself: the listing puts it in its opening search', async () => {
        // applied here a tick after opening, it was a second search racing the unfiltered opening
        // one — the later answer won, so the chip showed the view's filter over every row
        vi.useFakeTimers()
        saveView(window.location.pathname, { name: 'mine', values: { status: 'CLOSED' } })
        setDefaultView(window.location.pathname, 'mine')
        await mount()
        vi.advanceTimersByTime(10)
        expect(events).toEqual([])
    })

    it('its own words follow the page language (they used to be hard-coded English)', async () => {
        document.documentElement.lang = 'es'
        try {
            const bar = await mount({ status: 'OPEN' })
            expect($(bar, '.chip-remove').getAttribute('aria-label')).toBe('Quitar el filtro Status')
            document.body.innerHTML = ''
            const empty = await mount()
            ;($(empty, '.views-button') as HTMLButtonElement).click()
            await empty.updateComplete
            expect($$(empty, '.views-empty').map(e => e.textContent!.trim()))
                .toContain('Aplica algún filtro para guardar una vista')
        } finally {
            document.documentElement.lang = ''
        }
    })

    it('a click outside closes the panel', async () => {
        const bar = await mount()
        await openPanel(bar)
        expect($(bar, '.panel')).not.toBeNull()
        document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }))
        await bar.updateComplete
        expect($(bar, '.panel')).toBeNull()
    })

    it('draws no search box for a listing with nothing to search and no filters', async () => {
        // a nested listing over a source that takes no text: a box nobody can type in is a trap
        const bar = await mount({}, { searchable: false, filters: [] })
        expect($(bar, '.smart-search')).toBeNull()
        expect($(bar, 'input.free-text')).toBeNull()
        bar.remove()
    })

    it('draws no search box in a record\'s list for what the record itself fixes', async () => {
        const filters = [{ fieldId: 'orderId', label: 'Order', dataType: 'string', readOnly: true }]
        const alone = await mount({ orderId: '7' }, { searchable: false, filters })
        expect($(alone, '.chip-scope')).not.toBeNull()
        const host = document.createElement('div') as HTMLElement & { component?: unknown }
        host.component = { route: '/_subresource/Order/lines?_embeddedMediator=1' }
        document.body.appendChild(host)
        host.appendChild(alone)
        alone.requestUpdate()
        await alone.updateComplete
        expect($(alone, '.smart-search')).toBeNull()
        host.remove()
    })

    it('still draws the bar when only the free text is off but there are filters', async () => {
        const bar = await mount({}, { searchable: false })
        expect($(bar, '.smart-search')).not.toBeNull()
        expect($(bar, 'input.free-text')).toBeNull()
        bar.remove()
    })
    describe('quick filters (mainFilter, corpus listing-controls.json)', () => {
        const QUICK = [
            { fieldId: 'status', label: 'Status', dataType: 'string', mainFilter: true, options: [{ value: 'OPEN', label: 'Open' }, { value: 'CLOSED', label: 'Closed' }] },
            { fieldId: 'city', label: 'City', dataType: 'string' },
            { fieldId: 'code', label: 'Code', dataType: 'string', mainFilter: true },
            { fieldId: 'arrival', label: 'Arrival', dataType: 'date', stereotype: 'dateRange', mainFilter: true },
        ]
        const quickIds = (bar: MateuFilterBar) => $$(bar, '.quick-field').map(f => f.dataset.quickFilter)

        it('are drawn inline in declaration order, with one Search button', async () => {
            const bar = await mount({}, { filters: QUICK })
            expect(quickIds(bar)).toEqual(['status', 'code', 'arrival'])
            expect($$(bar, '.quick-search')).toHaveLength(1)
            // a range quick filter is two inputs, <id>_from and <id>_to
            expect($$(bar, '[data-quick-filter="arrival"] input').map(i => i.dataset.filterKey)).toEqual(['arrival_from', 'arrival_to'])
        })

        it('are not offered in the panel and draw no chip', async () => {
            const bar = await mount({ status: 'OPEN', city: 'Palma', code: 'X1' }, { filters: QUICK })
            await openPanel(bar)
            expect($$(bar, '.panel-row').map(r => r.textContent!.trim().split(/\s+/)[0])).toEqual(['City', 'Clear'])
            expect(chips(bar)).toEqual(['City: Palma'])
        })

        it('Enter in a quick text field writes the value and searches', async () => {
            const bar = await mount({}, { filters: QUICK })
            const input = $(bar, 'input[data-filter-key="code"]') as HTMLInputElement
            input.value = 'AB'
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
            expect(events).toEqual([
                { type: 'value-changed', detail: { fieldId: 'code', value: 'AB' } },
                { type: 'search-requested', detail: {} },
            ])
        })

        it('a pick is written, the Search button searches', async () => {
            const bar = await mount({}, { filters: QUICK })
            const select = $(bar, 'select[data-filter-key="status"]') as HTMLSelectElement
            select.value = 'CLOSED'
            select.dispatchEvent(new Event('change'))
            ;($(bar, '.quick-search') as HTMLButtonElement).click()
            expect(events).toEqual([
                { type: 'value-changed', detail: { fieldId: 'status', value: 'CLOSED' } },
                { type: 'search-requested', detail: {} },
            ])
        })

        it('clear-all clears them too', async () => {
            const bar = await mount({ city: 'Palma', status: 'OPEN' }, { filters: QUICK })
            await openPanel(bar)
            await pickRow(bar, 'Clear filters')
            const reset = events.find(e => e.type === 'filter-reset-requested')!
            expect(reset.detail.fieldIds).toEqual(expect.arrayContaining(['status', 'code', 'arrival_from', 'arrival_to', 'city']))
        })
    })
})

