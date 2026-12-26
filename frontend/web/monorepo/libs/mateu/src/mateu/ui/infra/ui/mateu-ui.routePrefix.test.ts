// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import './mateu-ui'
import type { MateuUi } from './mateu-ui'

/** #1661: a route that begins like the mount's path must not have the mount cut out of mid-segment. */
describe('mateu-ui route extraction at a segment boundary (#1661)', () => {
    const extract = (pathname: string, baseUrl: string, pathPrefix: string) => {
        const el = document.createElement('mateu-ui') as MateuUi
        el.baseUrl = baseUrl
        el.pathPrefix = pathPrefix
        return el.extractRouteWithoutParamsFromUrl({ location: { pathname, search: '' } } as unknown as Window)
    }
    it('keeps a route that starts like the mount (/shop + /shopItems)', () => {
        expect(extract('/shop/shopItems', '/shop', '/shop')).toBe('/shopItems')
    })
    it('still strips a real sub-route (/shop/orders)', () => {
        expect(extract('/shop/orders', '/shop', '/shop')).toBe('/orders')
    })
    it('mount root maps to empty', () => {
        expect(extract('/shop', '/shop', '/shop')).toBe('')
    })
    it('no prefix leaves the path', () => {
        expect(extract('/shopItems', '', '')).toBe('/shopItems')
    })
})
