import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { MateuTableCrud } from './mateu-table-crud'

/**
 * Restoring a listing's filters from the URL, so a shared/reloaded `?status=PAUSED,COMPLETED` shows
 * as an applied filter (the chip), not just a filtered result set.
 *
 * <p>The bar reads applied filters off `state[fieldId]`. Two things had to hold and only the first
 * did: the cold-load init puts the URL's filters into `state` (it always did) — but the SERVER's
 * search response then re-renders the crud with a fresh state that does not carry them, and the
 * init does not run again (same listing key), so the filter vanished from `state` while the server
 * kept filtering (it read the query). The bar showed nothing though the listing was filtered. The
 * fix re-applies the URL's filters — the source of truth, kept in sync by `_syncStateToUrl` — on
 * every component change, restoring only what the pushed state is missing.
 */
const changed = (keys: string[]) => new Map(keys.map(key => [key, undefined])) as any

const META = {
    id: 'c1',
    metadata: {
        initialPage: 0,
        pageSize: 10,
        filters: [{ fieldId: 'status', stereotype: 'multiSelect' }],
    },
}

// `: any` — the helper stands in for a MateuTableCrud instance whose `state` is an open bag the
// tests read arbitrary filter keys off (`state.status`, `state.searchText`); inferring the literal
// `{}` for `state` makes `tsc` reject those reads (TS2339) and breaks the lib build.
const crud = (over: Record<string, any> = {}): any => ({
    measureFill: vi.fn(),
    trimOverflow: vi.fn(),
    requestUpdate: vi.fn(),
    endLoading: vi.fn(),
    beginLoading: vi.fn(),
    scheduleMeasure: vi.fn(),
    handleSearchRequested: vi.fn(),
    data: {},
    id: 'listing',
    loadingSince: undefined,
    awaitingRows: false,
    _initializedForKey: undefined,
    state: {},
    _initStateFromUrl: (MateuTableCrud.prototype as any)._initStateFromUrl,
    _withDefaultView: (MateuTableCrud.prototype as any)._withDefaultView,
    _filterIds: (MateuTableCrud.prototype as any)._filterIds,
    _restoreUrlFiltersIfMissing: (MateuTableCrud.prototype as any)._restoreUrlFiltersIfMissing,
    _urlParams: (MateuTableCrud.prototype as any)._urlParams,
    _ownKeys: (MateuTableCrud.prototype as any)._ownKeys,
    _ownUrl: (MateuTableCrud.prototype as any)._ownUrl,
    _appliedUrl: undefined,
    component: META,
    ...over,
})

const run = (element: any) =>
    (MateuTableCrud.prototype as any).updated.call(element, changed(['component']))

describe('a listing restores its filters from the URL', () => {

    let priorWindow: any
    beforeEach(() => { priorWindow = (globalThis as any).window })
    afterEach(() => { (globalThis as any).window = priorWindow })

    const withSearch = (search: string) => {
        (globalThis as any).window = { location: { pathname: '/things', search }, innerHeight: 900 }
    }

    it('a URL size wins over the declared default and runs the opening search (listing-controls.json)', () => {
        withSearch('?size=50')
        const element = crud()
        run(element)
        expect(element.state.size).toBe(50)
        expect(element.handleSearchRequested).toHaveBeenCalled()
    })

    it('an unreadable URL size is ignored: the declared default stays', () => {
        withSearch('?size=abc')
        const element = crud()
        run(element)
        expect(element.state.size).toBe(10)
    })

    it('puts a single-value filter from the URL into the state on cold load', () => {
        withSearch('?status=COMPLETED')
        const element = crud()
        run(element)
        expect(element.state.status).toBe('COMPLETED')
    })

    it('puts a multi-value filter from the URL into the state on cold load', () => {
        withSearch('?status=PAUSED,COMPLETED')
        const element = crud()
        run(element)
        expect(element.state.status).toBe('PAUSED,COMPLETED')
    })

    it('re-applies a filter the server re-render dropped from the state', () => {
        // The regression this fixes. The listing is already initialised (its key is set); the search
        // response pushed a fresh state that carries none of the filters. The filter must come back
        // from the URL, or the bar shows no chip on a listing that IS filtered.
        withSearch('?status=PAUSED,COMPLETED')
        const element = crud({
            _initializedForKey: 'c1|',
            state: { styleForView: '', idFieldForRow: 'id' }, // the server's own state, no filters
        })
        run(element)
        expect(element.state.status).toBe('PAUSED,COMPLETED')
    })

    it('does not clobber in-progress input that the URL has not caught up with', () => {
        // Typing in the search box lives in state before it is applied (and synced to the URL).
        // A re-render mid-type must not revert it to the URL's older value.
        withSearch('?status=PAUSED') // URL has no searchText
        const element = crud({
            _initializedForKey: 'c1|',
            state: { searchText: 'half-typed' },
        })
        run(element)
        expect(element.state.searchText).toBe('half-typed')
        expect(element.state.status).toBe('PAUSED') // and the missing one is still restored
    })

    it('does not overwrite a filter the state already carries', () => {
        withSearch('?status=PAUSED')
        const element = crud({
            _initializedForKey: 'c1|',
            state: { status: 'RUNNING' }, // whatever the state has wins; only missing is restored
        })
        run(element)
        expect(element.state.status).toBe('RUNNING')
    })

    it('leaves the state reference untouched when there is nothing to restore', () => {
        withSearch('?status=PAUSED')
        const before = { status: 'PAUSED' }
        const element = crud({ _initializedForKey: 'c1|', state: before })
        run(element)
        // no needless new object -> no needless render
        expect(element.state).toBe(before)
    })
})

describe('a listing shows what its URL asks for, whatever it declares', () => {

    let priorWindow: any
    beforeEach(() => { priorWindow = (globalThis as any).window })
    afterEach(() => { (globalThis as any).window = priorWindow })

    const at = (pathname: string, search: string) => {
        (globalThis as any).window = { location: { pathname, search }, innerHeight: 900 }
    }

    it('takes the reserved id set (?ids=…) into the state and searches with it', () => {
        at('/things', '?ids=4MBZS7,JXD3G6')
        const element = crud()
        run(element)
        expect(element.state.ids).toBe('4MBZS7,JXD3G6')
        expect(element.handleSearchRequested).toHaveBeenCalled()
    })

    it('reads ?q= as the search text', () => {
        at('/things', '?q=Duarte')
        const element = crud()
        run(element)
        expect(element.state.searchText).toBe('Duarte')
    })

    it('starts over from the URL when the same listing is reached with another query', () => {
        // On /things?status=PAUSED, the assistant opens /things?ids=A,B: the listing is already
        // there (same key), the pushed state still says PAUSED. The new query wins, whole.
        at('/things', '?ids=A,B')
        const element = crud({
            _initializedForKey: 'c1|',
            _appliedUrl: '/things?status=PAUSED',
            state: { status: 'PAUSED', idFieldForRow: 'id' },
        })
        run(element)
        expect(element.state.status).toBeUndefined()
        expect(element.state.ids).toBe('A,B')
        expect(element.state.idFieldForRow).toBe('id')
        expect(element.handleSearchRequested).toHaveBeenCalled()
    })

    it('a menu click back to the bare listing clears what the query had narrowed', () => {
        at('/things', '')
        const element = crud({
            _initializedForKey: 'c1|',
            _appliedUrl: '/things?status=Cancelled',
            state: { status: 'Cancelled' },
        })
        run(element)
        expect(element.state.status).toBeUndefined()
        expect(element.handleSearchRequested).toHaveBeenCalled()
    })

    it('keeps the old behaviour when the PATH moved (a listing embedded in a record page)', () => {
        at('/orders/7/lines', '?status=PAUSED')
        const element = crud({
            _initializedForKey: 'c1|',
            _appliedUrl: '/orders/7?status=RUNNING',
            state: { status: 'RUNNING' },
        })
        run(element)
        expect(element.state.status).toBe('RUNNING')
        expect(element.handleSearchRequested).not.toHaveBeenCalled()
    })
})
