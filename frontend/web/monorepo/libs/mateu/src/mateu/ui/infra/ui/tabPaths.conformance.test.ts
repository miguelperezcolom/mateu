import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { tabPathIndex, tabPathRoute } from './tabRoutes'

/**
 * The tab-paths corpus (conformance/client/tab-paths.json): which tab of a (nested) strip a URL
 * opens, and the URL selecting a tab pushes. Redwood, React Native and IntelliJ run the same file.
 */
type Case = { name: string; path: string; ancestors: (string | null)[]; keys: (string | null)[]; key?: string; expected: number | string }
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/tab-paths.json', import.meta.url)), 'utf8',
)) as { selected: Case[]; paths: Case[] }

describe('tab paths conformance: the tab a URL opens', () => {
    for (const c of corpus.selected) {
        it(c.name, () => expect(tabPathIndex(c.path, c.ancestors, c.keys)).toBe(c.expected))
    }
})

describe('tab paths conformance: the URL a tab pushes', () => {
    for (const c of corpus.paths) {
        it(c.name, () => expect(tabPathRoute(c.path, c.ancestors, c.keys, c.key!)).toBe(c.expected))
    }
})
