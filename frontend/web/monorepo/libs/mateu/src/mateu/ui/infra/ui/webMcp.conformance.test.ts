import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fixedTools, inputProblem, menuRoutesOf, refusalText, resultText, screenTools, toolNameOf } from './webMcp'

/**
 * The WebMCP corpus (conformance/client/webmcp-tools.json), run against the web builder — the
 * REFERENCE: a case's `expected` is what this module answers. `WEBMCP_CORPUS_WRITE=true` writes
 * them (after a deliberate change); Redwood's port (poc/webMcp.mjs) runs the same file.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface Case { name: string, kind: string, input: any, expected?: unknown }
const file = fileURLToPath(new URL('../../../../../../../../../../conformance/client/webmcp-tools.json', import.meta.url))
const corpus = JSON.parse(readFileSync(file, 'utf8')) as { description: string, cases: Case[] }

/** What the reference answers for a case (JSON round-tripped: undefined members drop out). */
export function answerOf(c: Case): unknown {
    const i = c.input
    switch (c.kind) {
        case 'tools': return JSON.parse(JSON.stringify({
            fixed: fixedTools(i.appTitle, menuRoutesOf(i.menu)),
            screen: screenTools(i.summary, i.actionMeta),
        }))
        case 'inputProblem': return inputProblem(i.schema, i.value) ?? null
        case 'resultText': return resultText(i.screen, i.full)
        case 'refusal': return refusalText(i.code, i.id)
        case 'toolName': return toolNameOf(i.actionId)
        default: throw new Error('unknown kind ' + c.kind)
    }
}

if (process.env.WEBMCP_CORPUS_WRITE === 'true') {
    for (const c of corpus.cases) c.expected = answerOf(c)
    writeFileSync(file, JSON.stringify(corpus, null, 2) + '\n')
}

describe('client conformance corpus — WebMCP tools (web, the reference)', () => {
    it('has unique names and every case an expected answer', () => {
        expect(new Set(corpus.cases.map(c => c.name)).size).toBe(corpus.cases.length)
        expect(corpus.cases.filter(c => !('expected' in c)).map(c => c.name)).toEqual([])
    })
    for (const c of corpus.cases) {
        it(c.name, () => expect(answerOf(c)).toEqual(c.expected))
    }
})
