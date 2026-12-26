import { describe, expect, it } from 'vitest'
import { stripRoutePrefix } from './routePrefix'

describe('stripRoutePrefix — segment boundary (#1661)', () => {
    it('does not cut mid-segment', () => {
        expect(stripRoutePrefix('/shopItems', '/shop')).toBe('/shopItems')
        expect(stripRoutePrefix('/shop/shopItems', '/shop')).toBe('/shopItems')
    })
    it('strips a real sub-route and keeps its leading slash', () => {
        expect(stripRoutePrefix('/shop/orders', '/shop')).toBe('/orders')
    })
    it('exact match is the mount root', () => {
        expect(stripRoutePrefix('/shop', '/shop')).toBe('')
    })
    it('empty prefix leaves the path', () => {
        expect(stripRoutePrefix('/shopItems', '')).toBe('/shopItems')
        expect(stripRoutePrefix('/x', undefined)).toBe('/x')
    })
    it('a trailing-slash prefix owns everything under it', () => {
        expect(stripRoutePrefix('/shop/orders', '/shop/')).toBe('/orders')
        expect(stripRoutePrefix('/shopItems', '/shop/')).toBe('/shopItems')
    })
    it('the mount itself with a query or a hash is still the mount', () => {
        expect(stripRoutePrefix('/shop?status=open', '/shop')).toBe('?status=open')
        expect(stripRoutePrefix('/shop#expand=notes', '/shop')).toBe('#expand=notes')
        expect(stripRoutePrefix('/shopItems?status=open', '/shop')).toBe('/shopItems?status=open')
    })
})
