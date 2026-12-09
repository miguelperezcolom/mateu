import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isExternalRoute, rowRouteTarget } from './rowRoute'

/**
 * The row-route corpus (conformance/client/row-routes.json) on the web — the reference. Redwood,
 * React Native and IntelliJ run the same file. `expected` is the mount-relative route without its
 * leading `/` (an app route is the same place spelled either way), or the URL.
 */
interface Case {
    name: string
    template: string
    row: Record<string, unknown>
    state?: Record<string, unknown>
    data?: Record<string, unknown>
    route?: Record<string, unknown>
    current: string
    expected: string | null
}
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/row-routes.json', import.meta.url)), 'utf8',
)) as { cases: Case[] }

const normalized = (route: string | undefined): string | null =>
    route === undefined ? null : isExternalRoute(route) ? route : route.replace(/^\/+/, '')

describe('client conformance corpus — row routes (web, the reference)', () => {
    for (const c of corpus.cases) {
        it(c.name, () => expect(normalized(rowRouteTarget(c.template, c.row,
            { state: c.state, data: c.data, route: c.route }, c.current))).toBe(c.expected))
    }
    it('the route scope comes from the data a view was sent with', () => {
        expect(rowRouteTarget('/c/${route.customerId}/o/${row.id}', { id: 2 },
            { data: { _routeParams: { customerId: 'acme' } } }, '/x')).toBe('/c/acme/o/2')
    })
})
