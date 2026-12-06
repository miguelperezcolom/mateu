import { describe, expect, it } from 'vitest'
import { readsRouteScope } from './routeScope'

describe('a REST source that reads the route scope waits for it', () => {
    it('a url, header or body naming ${route.x} reads it', () => {
        expect(readsRouteScope({ url: '/api/customers/${route.customerId}/orders' } as never)).toBe(true)
        expect(readsRouteScope({ url: '/x', headers: { 'X-C': '${ route.customerId }' } } as never)).toBe(true)
    })
    it('one that does not, or reads another scope, does not', () => {
        expect(readsRouteScope({ url: '/api/customers?page=${state.page ?? 0}' } as never)).toBe(false)
        expect(readsRouteScope({ url: '/api/${state.routeName}/${state.route.id}' } as never)).toBe(false)
        expect(readsRouteScope(undefined)).toBe(false)
    })
})
