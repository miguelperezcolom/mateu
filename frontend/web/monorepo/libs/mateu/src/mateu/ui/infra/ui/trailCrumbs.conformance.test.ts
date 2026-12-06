import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { trailCrumbs, type TrailLevel } from './breadcrumbTrail'
import { normRoute } from './navTree'

/**
 * The trail corpus (conformance/client/trail-crumbs.json) on the web — the reference. Redwood,
 * React Native and IntelliJ run the same file: how the server's trail (`_trail`) becomes crumbs.
 */
interface Case {
    name: string
    trail: TrailLevel[]
    pageTitle?: string
    seen?: Record<string, string>
    expected: { text: string, route?: string }[]
}
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/trail-crumbs.json', import.meta.url)), 'utf8',
)) as { cases: Case[] }

describe('client conformance corpus — trail crumbs (web, the reference)', () => {
    for (const c of corpus.cases) {
        it(c.name, () => {
            const seen = new Map(Object.entries(c.seen ?? {}).map(([route, title]) => [normRoute(route), title]))
            expect(trailCrumbs(c.trail, c.pageTitle, route => seen.get(normRoute(route)))).toEqual(c.expected)
        })
    }
})
