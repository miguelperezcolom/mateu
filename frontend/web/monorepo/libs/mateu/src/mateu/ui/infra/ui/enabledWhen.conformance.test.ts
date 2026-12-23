import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { evaluate } from './expression'

/**
 * What a button's `enabledWhen` says over an empty, a missing or a wrong value
 * (conformance/client/enabled-when.json). This evaluator is the REFERENCE: the servers, which
 * re-check the condition before they run the action, are held to the same answers.
 */
interface Case { field: string; enabledWhen: string; enabled: Record<string, boolean | 'error'> }
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/enabled-when.json', import.meta.url)), 'utf8',
)) as { values: Record<string, Record<string, unknown>>; cases: Case[] }

describe('client conformance corpus — enabledWhen over empty values (web, the reference)', () => {
    for (const c of corpus.cases) {
        it(c.enabledWhen, () => {
            const said = Object.fromEntries(Object.keys(c.enabled).map(name => {
                const state: Record<string, unknown> = { limit: 2 }
                if (name !== 'missing') state[c.field] = corpus.values[c.field][name]
                try {
                    return [name, !!evaluate(c.enabledWhen, { state, appState: {}, selection: [], selectionCount: 0 })]
                } catch {
                    return [name, 'error']
                }
            }))
            expect(said).toEqual(c.enabled)
        })
    }
})
