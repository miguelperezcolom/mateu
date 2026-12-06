import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { actionState, menuEntries, overflowSplit, selectionOf, type ActionNode, type ActionScope, type MenuEntry } from './actionTree.ts'

/**
 * The hierarchical-actions corpus (conformance/client/action-enablement.json). The web (libs/mateu, the
 * reference), Redwood and IntelliJ run the same file.
 */
type Expected = { kind: string; label?: string; enabled?: boolean; reason?: string | null; confirm?: string | null; children?: Expected[] }
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../conformance/client/action-enablement.json', import.meta.url)), 'utf8',
)) as {
    selectionOf: { name: string; state: Record<string, unknown>; listingId?: string; expectedCount: number }[]
    enablement: { name: string; button: ActionNode; scope: ActionScope; expected: unknown }[]
    menus: { name: string; items: ActionNode[]; scope: ActionScope; expected: Expected[] }[]
    overflow: { name: string; buttons: ActionNode[]; capacity: number; expected: { inline: string[]; overflow: string[] } }[]
}

/** An entry as the corpus writes it: only kind/label/enabled, plus reason/confirm/children when set. */
const shape = (entries: MenuEntry[]): Expected[] => entries.map(e => {
    if (e.kind !== 'item') return e.kind === 'heading' ? { kind: e.kind, label: e.label } : { kind: e.kind }
    const out: Expected = { kind: 'item', label: e.label, enabled: e.enabled }
    if (e.reason) out.reason = e.reason
    if (e.confirm) out.confirm = e.confirm
    if (e.children) out.children = shape(e.children)
    return out
})

describe('action enablement conformance — selectionOf', () => {
    for (const c of corpus.selectionOf) it(c.name, () => assert.equal(selectionOf(c.state, c.listingId).length, c.expectedCount))
})

describe('action enablement conformance — enablement', () => {
    for (const c of corpus.enablement) it(c.name, () => assert.deepEqual(actionState(c.button, c.scope), c.expected))
})

describe('action enablement conformance — menus', () => {
    for (const c of corpus.menus) it(c.name, () => assert.deepEqual(shape(menuEntries(c.items, c.scope)), c.expected))
})

describe('action enablement conformance — overflow', () => {
    for (const c of corpus.overflow) it(c.name, () => {
        const { inline, overflow } = overflowSplit(c.buttons, c.capacity)
        assert.deepEqual({ inline: inline.map(b => b.label), overflow: overflow.map(b => b.label) }, c.expected)
    })
})
