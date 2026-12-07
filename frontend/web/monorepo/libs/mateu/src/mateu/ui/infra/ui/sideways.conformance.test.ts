import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { landingOf, RememberedPage, sidewaysOf } from './sideways'

/**
 * The sideways corpus (conformance/client/sideways.json) on the web — the reference. Redwood,
 * React Native and IntelliJ run the same file.
 */
interface SidewaysCase { name: string, collection: RememberedPage, current: string, expected: unknown }
interface LandingCase {
    name: string, collection: RememberedPage, current: string,
    step: { page: number, pick: 'first' | 'last' }, fetched: { ids: string[], routes?: string[], labels?: string[], total?: number },
    expected: string | null
}
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/sideways.json', import.meta.url)), 'utf8',
)) as { sideways: SidewaysCase[], landings: LandingCase[] }

describe('client conformance corpus — sideways navigation (web, the reference)', () => {
    for (const c of corpus.sideways) {
        it(c.name, () => expect(sidewaysOf(c.collection, c.current)).toEqual(c.expected))
    }
    for (const c of corpus.landings) {
        it('landing: ' + c.name, () => expect(landingOf(c.collection, c.current, c.step, c.fetched)?.route ?? null).toBe(c.expected))
    }
})
