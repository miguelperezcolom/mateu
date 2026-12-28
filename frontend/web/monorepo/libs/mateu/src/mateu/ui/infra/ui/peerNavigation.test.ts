import { describe, expect, it } from 'vitest'
import { peerRouteLeavesApp } from './peerNavigation'

describe('peerRouteLeavesApp', () => {
    it('treats root-relative site paths as leaving the app', () => {
        expect(peerRouteLeavesApp('/x')).toBe(true)
        expect(peerRouteLeavesApp('/')).toBe(true)
    })

    it('treats full URLs and URI schemes as leaving the app', () => {
        expect(peerRouteLeavesApp('https://example.com/orders')).toBe(true)
        expect(peerRouteLeavesApp('http://example.com')).toBe(true)
        expect(peerRouteLeavesApp('mailto:user@example.com')).toBe(true)
    })

    it('treats relative app routes as staying inside the app', () => {
        expect(peerRouteLeavesApp('orders/2')).toBe(false)
        expect(peerRouteLeavesApp('2')).toBe(false)
        expect(peerRouteLeavesApp('')).toBe(false)
    })
})
