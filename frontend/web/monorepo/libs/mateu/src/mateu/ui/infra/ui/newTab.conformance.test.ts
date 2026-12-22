import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isPlainClick, wantsNewTab } from './newTab'

/**
 * The new-tab gesture corpus (conformance/client/new-tab-gestures.json) on the web — the reference.
 * Redwood and the React renderers run the same file.
 */
interface Case {
    name: string
    event: Record<string, unknown>
    link: 'app' | 'browser'
    action: 'newTab' | 'here'
}
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/new-tab-gestures.json', import.meta.url)), 'utf8',
)) as { cases: Case[] }

describe('client conformance corpus — new-tab gestures (web, the reference)', () => {
    for (const c of corpus.cases) {
        it(c.name, () => {
            expect(isPlainClick(c.event) ? 'app' : 'browser').toBe(c.link)
            expect(wantsNewTab(c.event) ? 'newTab' : 'here').toBe(c.action)
        })
    }
})
