import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { levelKeyOf, siblingsOf, switchableLevels, switcherEntries, switchTarget, withRecent } from './levelSwitcher'

/**
 * The level switcher corpus (conformance/client/level-switcher.json) on the web — the reference.
 * Redwood, React Native and IntelliJ run the same file.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/level-switcher.json', import.meta.url)), 'utf8',
)) as Record<string, Any[]>

describe('client conformance corpus — level switcher (web, the reference)', () => {
    for (const c of corpus.switchable) it('switchable: ' + c.name, () => expect(switchableLevels(c.trail)).toEqual(c.expected))
    for (const c of corpus.targets) it('target: ' + c.name, () => expect(switchTarget(c.trail, c.index, c.chosen)).toBe(c.expected))
    for (const c of corpus.siblings) it('siblings: ' + c.name, () => expect(siblingsOf(c.page, c.levelRoute)).toEqual(c.expected))
    for (const c of corpus.entries) {
        it('entries: ' + c.name, () => expect(switcherEntries({
            current: c.current, declared: c.declared, siblings: c.siblings, recents: c.recents, query: c.query,
        })).toEqual(c.expected))
    }
    for (const c of corpus.recents) {
        it('recents: ' + c.name, () => expect(withRecent(c.recents, c.visited, c.max ?? undefined)).toEqual(c.expected))
    }
    for (const c of corpus.levelKeys) it('level key: ' + c.name, () => expect(levelKeyOf(c.trail, c.index)).toBe(c.expected))
})
