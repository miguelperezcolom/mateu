import { describe, expect, it } from 'vitest'
import { nextHistoryUrl, isScreenChange, pathBelowConsumedRoute, routeTargetUrl } from './navigationUrl'

const at = (url: string) => {
    const [pathname, search] = url.split('?')
    return { pathname, search: search ? '?' + search : '' }
}

/**
 * The address bar has to follow the filters, not just the path.
 *
 * A listing keeps its filters in the query string, so "the same page with different filters" is a
 * different destination. Comparing paths alone made a navigation to the page already on screen do
 * nothing — silently, which is the part that cost an afternoon.
 */
describe('nextHistoryUrl', () => {

    it('pushes when the path changes', () => {
        expect(nextHistoryUrl(at('/orders'), at('/processes'))).toBe('/processes')
    })

    it('pushes when only the query string changes — the case that used to be missed', () => {
        expect(nextHistoryUrl(at('/processes'), at('/processes?status=RUNNING')))
            .toBe('/processes?status=RUNNING')
    })

    it('pushes when the filters change from one value to another', () => {
        expect(nextHistoryUrl(at('/processes?status=ERROR'), at('/processes?status=RUNNING')))
            .toBe('/processes?status=RUNNING')
    })

    it('pushes when the filters are cleared', () => {
        expect(nextHistoryUrl(at('/processes?status=RUNNING'), at('/processes'))).toBe('/processes')
    })

    it('does not push the destination already showing', () => {
        expect(nextHistoryUrl(at('/processes?status=RUNNING'), at('/processes?status=RUNNING')))
            .toBeNull()
    })

    it('does not push when nothing is addressed at all', () => {
        expect(nextHistoryUrl(at(''), at(''))).toBeNull()
    })

    it('leads with a slash even when the target does not', () => {
        expect(nextHistoryUrl(at('/orders'), at('processes'))).toBe('/processes')
    })
})

describe('isScreenChange', () => {
    it('is a screen change when the path differs (a nested crud form back to its listing)', () => {
        expect(isScreenChange('http://h/customers/3/orders/new', { pathname: '/customers/3/orders', search: '' })).toBe(true)
    })
    it('is a screen change when only the query differs', () => {
        expect(isScreenChange('http://h/orders?status=OPEN', { pathname: '/orders', search: '' })).toBe(true)
    })
    it('is not a screen change when only the hash differs', () => {
        expect(isScreenChange('http://h/booking#expand=pax', { pathname: '/booking', search: '' })).toBe(false)
    })
    it('is not a screen change with no previous url', () => {
        expect(isScreenChange(undefined, { pathname: '/x', search: '' })).toBe(false)
    })
})

describe('routeTargetUrl under a context path (servlet context path, X-Forwarded-Prefix)', () => {
    const origin = 'https://example.com'
    const path = (u: URL) => u.pathname + u.search
    // the server stamps baseUrl = pathPrefix = prefix + mount, publicBase = prefix (PublicBase)
    it('keeps the prefix for an absolute route', () => {
        expect(path(routeTargetUrl('/3/edit', '/ctx/books', '/ctx/books', origin, '/ctx'))).toBe('/ctx/books/3/edit')
    })
    it('does not repeat the mount the server already put on the route', () => {
        expect(path(routeTargetUrl('/books/new', '/ctx/books', '/ctx/books', origin, '/ctx'))).toBe('/ctx/books/new')
    })
    it('resolves a relative route against the prefixed base url', () => {
        expect(path(routeTargetUrl('section1', '/ctx/books', '/ctx/books', origin, '/ctx'))).toBe('/ctx/books/section1')
    })
    it('works for the root mount and a query-only route', () => {
        expect(path(routeTargetUrl('?q=x', '/ctx', '/ctx', origin, '/ctx'))).toBe('/ctx?q=x')
    })
})

describe('routeTargetUrl', () => {
    const origin = 'http://localhost:8080'
    const path = (u: URL) => u.pathname + u.search

    it('keeps a deep-linked listing on its own path — a query-only route is the same mount', () => {
        // the bug: /books?genre=NOVEL became /books/books?genre=NOVEL on opening
        expect(path(routeTargetUrl('?genre=NOVEL', '/books', '/books', origin))).toBe('/books?genre=NOVEL')
    })

    it('resolves a query-only route at the root mount', () => {
        expect(path(routeTargetUrl('?q=x', '', '', origin))).toBe('/?q=x')
    })

    it('resolves an absolute route against the mount', () => {
        expect(path(routeTargetUrl('/3/edit', '/books', '/books', origin))).toBe('/books/3/edit')
        expect(path(routeTargetUrl('', '/books', '/books', origin))).toBe('/books')
    })

    it('resolves the mount itself to the mount — a crud back on its listing', () => {
        // the bug: after a delete or a bulk action the address bar became /products/products
        expect(path(routeTargetUrl('/products', '/products', '/products', origin))).toBe('/products')
        expect(path(routeTargetUrl('/products?page=1', '/products', '/products', origin))).toBe('/products?page=1')
    })

    it('resolves an absolute route that already carries the mount', () => {
        expect(path(routeTargetUrl('/books/3', '/books', '/books', origin))).toBe('/books/3')
    })

    it('a relative route is a segment below the mount, on a YAML mount and on an @UI app', () => {
        // the bug: a RouteLink `second` on the YAML mount /yaml-mount (pathPrefix "") pushed /yaml-mountsecond
        expect(path(routeTargetUrl('second', '/yaml-mount', '', origin))).toBe('/yaml-mount/second')
        expect(path(routeTargetUrl('second', '/fed', '/fed', origin))).toBe('/fed/second')
        expect(path(routeTargetUrl('second', '', '', origin))).toBe('/second')
        expect(path(routeTargetUrl('a/b?x=1', '/fed', '/fed', origin))).toBe('/fed/a/b?x=1')
    })

    it('under a public base (a context path, a prefix-stripping proxy) every spelling lands under it', () => {
        // the page writes pathPrefix=/crm/products; the server still spells inner routes /products/new
        expect(path(routeTargetUrl('/products/new', '/crm/products', '/crm/products', origin, '/crm'))).toBe('/crm/products/new')
        expect(path(routeTargetUrl('/products', '/crm/products', '/crm/products', origin, '/crm'))).toBe('/crm/products')
        expect(path(routeTargetUrl('/3/edit', '/crm/products', '/crm/products', origin, '/crm'))).toBe('/crm/products/3/edit')
        expect(path(routeTargetUrl('?page=1', '/crm/products', '/crm/products', origin, '/crm'))).toBe('/crm/products?page=1')
        // a YAML mount: pathPrefix is the base itself, the route the whole path below it
        expect(path(routeTargetUrl('/yaml-mount/x', '/crm/yaml-mount', '/crm', origin, '/crm'))).toBe('/crm/yaml-mount/x')
        expect(path(routeTargetUrl('second', '/crm/yaml-mount', '/crm', origin, '/crm'))).toBe('/crm/yaml-mount/second')
        // a root app under the base
        expect(path(routeTargetUrl('/orders', '/crm', '/crm', origin, '/crm'))).toBe('/crm/orders')
    })
})

describe('pathBelowConsumedRoute takes whole segments only', () => {
    it('leaves a sibling route that merely starts with the same letters', () => {
        expect(pathBelowConsumedRoute('/shop/ordersArchive', '/shop', '/orders')).toBeUndefined()
        expect(pathBelowConsumedRoute('/ordersArchive', '', '/orders')).toBeUndefined()
        expect(pathBelowConsumedRoute('/customers/70/notes', '/', '/customers/7')).toBeUndefined()
        expect(pathBelowConsumedRoute('/shop/ordersArchive', '/shop', '/shop/orders')).toBeUndefined()
    })

    it('still takes off the route itself and what is below it', () => {
        expect(pathBelowConsumedRoute('/shop/orders', '/shop', '/orders')).toBe('/shop/')
        expect(pathBelowConsumedRoute('/shop/orders/7', '/shop', '/orders')).toBe('/shop/7')
        expect(pathBelowConsumedRoute('/shop/orders/7', '/shop', '/shop/orders')).toBe('/7')
    })
})
