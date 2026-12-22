// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import ConnectedElement from './ConnectedElement'
import UICommand from '@mateu/shared/apiClients/dtos/UICommand'
import UIFragment from '@mateu/shared/apiClients/dtos/UIFragment'
import { noteClickForTest, resetNewTabIntent, withNewTabIntent } from './newTab'
import { leaveToRoute, routeHref, topRouteHref } from './rowRoute'
import { menuRouteOf } from './navigationUrl'
import { viewRecordPath, SAVED_IN_DRAWER_EVENT, EMBEDDED_MARKER } from './rowOpen'
import { dirtyGuard } from './dirtyGuard'

/**
 * "Open in a new tab" wired through the web renderer (newTab.ts): the answer to an action whose
 * click asked for a new tab opens its NavigateTo there, a navigation run from such a click opens in
 * a new tab, and the hrefs the anchors carry name the place the plain click goes to.
 */

class TestConnected extends ConnectedElement {
    applyFragment(_fragment: UIFragment) {}
    manageActionRequestedEvent(_event: CustomEvent) {}
}
customElements.define('test-connected-newtab', TestConnected)
const cmd = (type: string, data?: unknown) => ({ type, data } as unknown as UICommand)

afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
    resetNewTabIntent()
    dirtyGuard.markClean()
})

describe('an action answer with a NavigateTo', () => {
    const withLocation = (body: (assign: ReturnType<typeof vi.fn>) => void) => {
        const assign = vi.fn()
        const location = window.location
        Object.defineProperty(window, 'location', { configurable: true, value: { ...location, href: location.href, origin: location.origin, assign } })
        try { body(assign) } finally { Object.defineProperty(window, 'location', { configurable: true, value: location }) }
    }

    it('opens the destination in a new tab when its click asked for one, and this screen stays', () => {
        const el = document.body.appendChild(document.createElement('test-connected-newtab')) as TestConnected
        const open = vi.spyOn(window, 'open').mockReturnValue(null)
        withLocation((assign) => {
            dirtyGuard.markDirty()
            withNewTabIntent(true, () => el.applyCommand(cmd('NavigateTo', '/orders/3')))
            expect(open).toHaveBeenCalledTimes(1)
            expect(open.mock.calls[0][0]).toBe(window.location.origin + '/orders/3')
            expect(open.mock.calls[0][1]).toBe('_blank')
            expect(String(open.mock.calls[0][2])).toContain('noopener')
            expect(assign).not.toHaveBeenCalled()
            // what was typed here is still unsaved: the screen did not go anywhere
            expect(dirtyGuard.dirty).toBe(true)
        })
    })

    it('navigates in place as always when it did not', () => {
        const el = document.body.appendChild(document.createElement('test-connected-newtab')) as TestConnected
        const open = vi.spyOn(window, 'open').mockReturnValue(null)
        withLocation((assign) => {
            withNewTabIntent(false, () => el.applyCommand(cmd('NavigateTo', '/orders/3')))
            expect(assign).toHaveBeenCalledTimes(1)
            expect(open).not.toHaveBeenCalled()
        })
    })

    it('the request\'s intent wins over a later click', () => {
        const el = document.body.appendChild(document.createElement('test-connected-newtab')) as TestConnected
        const open = vi.spyOn(window, 'open').mockReturnValue(null)
        withLocation((assign) => {
            noteClickForTest(true)
            withNewTabIntent(false, () => el.applyCommand(cmd('NavigateTo', '/orders/3')))
            expect(assign).toHaveBeenCalled()
            expect(open).not.toHaveBeenCalled()
        })
    })

    it('a refused URL is refused in a new tab too', () => {
        const el = document.body.appendChild(document.createElement('test-connected-newtab')) as TestConnected
        const open = vi.spyOn(window, 'open').mockReturnValue(null)
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        withNewTabIntent(true, () => el.applyCommand(cmd('NavigateTo', 'javascript:alert(1)')))
        expect(open).not.toHaveBeenCalled()
    })
})

describe('leaveToRoute (routed buttons, rows, cards)', () => {
    it('after a Ctrl/⌘ or middle click opens the route in a new tab, without asking about unsaved changes', () => {
        const from = document.body.appendChild(document.createElement('div'))
        const open = vi.spyOn(window, 'open').mockReturnValue(null)
        const routed = vi.fn()
        from.addEventListener('route-changed', routed)
        dirtyGuard.markDirty()
        const confirm = vi.spyOn(dirtyGuard, 'confirmLeave')
        noteClickForTest(true)
        expect(leaveToRoute(from, '/customers/7')).toBe(true)
        expect(open).toHaveBeenCalledWith('/customers/7', '_blank', 'noopener')
        expect(routed).not.toHaveBeenCalled()
        expect(confirm).not.toHaveBeenCalled()
    })

    it('after a plain click navigates in place', () => {
        const from = document.body.appendChild(document.createElement('div'))
        const open = vi.spyOn(window, 'open').mockReturnValue(null)
        const routed = vi.fn()
        from.addEventListener('route-changed', routed)
        noteClickForTest(false)
        leaveToRoute(from, '/customers/7')
        expect(open).not.toHaveBeenCalled()
        expect(routed).toHaveBeenCalled()
    })
})

describe('the hrefs', () => {
    const ui = (attrs: { baseUrl?: string, pathPrefix?: string }) => {
        const el = document.createElement('mateu-ui-fake') as HTMLElement & { baseUrl?: string, pathPrefix?: string }
        // closestAcrossShadows looks the top-level shell up by its tag
        const host = document.createElement('mateu-ui') as HTMLElement & { baseUrl?: string, pathPrefix?: string }
        host.baseUrl = attrs.baseUrl
        host.pathPrefix = attrs.pathPrefix
        document.body.appendChild(host)
        host.appendChild(el)
        return el
    }

    it('a route the top-level shell is told about resolves under its mount', () => {
        expect(topRouteHref(ui({ baseUrl: '/back-office', pathPrefix: '/back-office' }), '/people/3')).toBe('/back-office/people/3')
    })

    it('a route at the root mount', () => {
        expect(topRouteHref(ui({ baseUrl: '', pathPrefix: '' }), '/people/3?tab=x')).toBe('/people/3?tab=x')
    })

    it('a whole URL is its own href; a refused scheme has none', () => {
        const from = ui({ baseUrl: '', pathPrefix: '' })
        expect(routeHref(from, 'https://example.com/x')).toBe('https://example.com/x')
        expect(routeHref(from, 'javascript:alert(1)')).toBeUndefined()
        expect(routeHref(from, '')).toBeUndefined()
    })

    it('a menu entry\'s route is the one selectRoute reports (consumed route and uriPrefix applied)', () => {
        const origin = 'http://localhost'
        expect(menuRouteOf('/orders', undefined, undefined, '', origin).route).toBe('/orders')
        expect(menuRouteOf('/orders?status=open', undefined, undefined, '', origin).route).toBe('/orders?status=open')
        // a record master's tab: the consumed route is taken off and the prefix put back
        expect(menuRouteOf('/customers/7/notes', '/customers/7', '/customers/7', '', origin).route).toBe('/customers/7/notes')
        expect(menuRouteOf('/_page', undefined, undefined, '', origin).route).toBe('')
    })
})

describe('viewRecordPath — where a CRUD row\'s `view` lands', () => {
    const row = { id: 'A 1', name: 'x' }
    it('the listing\'s path and the row id', () => {
        expect(viewRecordPath({ path: '/shop/customers', row, state: { idFieldForRow: 'id' } })).toBe('/shop/customers/A%201')
        expect(viewRecordPath({ path: '/shop/customers/?q=a', row, state: { idFieldForRow: 'id' } })).toBe('/shop/customers/A%201')
    })
    it('without idFieldForRow, the listing\'s identifier column', () => {
        expect(viewRecordPath({ path: '/books', row: { code: 'B-1' }, state: {}, idField: 'code' })).toBe('/books/B-1')
        expect(viewRecordPath({ path: '/books', row: { code: 'B-1', id: 9 }, state: { idFieldForRow: 'id' }, idField: 'code' })).toBe('/books/9')
    })
    it('nothing when it cannot be named', () => {
        expect(viewRecordPath({ path: '/c', row, state: {} })).toBeUndefined()
        expect(viewRecordPath({ path: '/c', row: { name: 'x' }, state: { idFieldForRow: 'id' } })).toBeUndefined()
        expect(viewRecordPath({ path: '/c', row: { ...row, viewable: false }, state: { idFieldForRow: 'id' } })).toBeUndefined()
        expect(viewRecordPath({ path: '/c', row, state: { idFieldForRow: 'id', [EMBEDDED_MARKER]: 'true' } })).toBeUndefined()
        expect(viewRecordPath({ path: '/c', row, state: { idFieldForRow: 'id' }, route: '/x/_embeddedMediator' })).toBeUndefined()
        expect(viewRecordPath({ path: '/c', row, state: { idFieldForRow: 'id' }, triggers: [{ eventName: SAVED_IN_DRAWER_EVENT }] })).toBeUndefined()
    })
})
