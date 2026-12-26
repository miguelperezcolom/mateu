import { describe, expect, it } from 'vitest'
import { interpolateUrl } from './interpolation.ts'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
    batchCallParameters, batchCellValue, batchIdsOf, cellCallParameters, cellKeyOf, CellQueue, cellValueOf, keyText, pathOf, resolveSource, columnSealOrigin, COLUMN_SEAL_ORIGIN,
    intoKeys, matchBatch, MAX_CONCURRENT_CELLS, mergeLoaded, placeholderOf, problemOfLoad, RELOAD_DEBOUNCE_MS, reloads,
    requestKeyOf, ROW_SEAL, ROW_SEALS, readsOf, REQUEST_UNKNOWN, SAVE_NOT_AVAILABLE_TEXT, SAVE_REFUSED_TEXT, STALE_TEXT, sourceTemplateText, matchProxiedBatch, batchRowKeyOf, batchKeyOf, batchTemplateOf, countsAsStateChange, StaleGuard, unwrapProxied, answerOfFetch, partStatusOf, FETCH_TIMEOUT_MS, MAX_LOAD_RERUNS, rerunMayStart, rerunVerdict, saveGate, Turns, type CellAnswer, type LoadDto,
} from './deferredParts.ts'

// The corpora every renderer runs (React Native imports this module; Redwood and IntelliJ port it).
type Json = Record<string, any>
const read = (name: string): Json => JSON.parse(readFileSync(fileURLToPath(
    new URL(`../../../../../../../../../../conformance/client/${name}`, import.meta.url)), 'utf8'))
const corpus = read('deferred-parts.json')
const placeholders = read('deferred-placeholder.json')

// `fooJson` fields are JSON text, parsed by each runner's own parser (so 7.0 stays a double where it can)
const j = (c: Json, name: string) => (c[name + 'Json'] !== undefined ? JSON.parse(c[name + 'Json']) : c[name])
const normal = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x) => (x === undefined ? null : x)))

describe('deferred parts', () => {
    it('the constants', () => {
        expect({ MAX_CONCURRENT_CELLS, RELOAD_DEBOUNCE_MS, COLUMN_SEAL_ORIGIN, ROW_SEAL, ROW_SEALS, REQUEST_UNKNOWN, FETCH_TIMEOUT_MS, MAX_LOAD_RERUNS }).toEqual(corpus.constants)
    })

    for (const c of corpus.problems) it('problem: ' + c.name, () => expect(problemOfLoad(c.load, c.where, c.partId)).toBe(c.expected))
    for (const c of corpus.into) it('into: ' + c.name, () => expect(intoKeys(c.load, c.partId)).toEqual(c.expected))

    for (const c of corpus.requestKeys) {
        it('request key: ' + c.name, () => {
            const render = (t: string) => (t in c.rendered ? c.rendered[t] : t)
            expect(requestKeyOf(c.a as LoadDto, render, c.scopeA) === requestKeyOf(c.b as LoadDto, render, c.scopeB)).toBe(c.equal)
        })
    }

    for (const c of corpus.reloads) {
        it('reload: ' + c.name, () => expect(reloads(c.load, c.previous, c.next, c.action, c.stateChangedBy ? countsAsStateChange(c.stateChangedBy) : c.stateChanged === true)).toBe(c.expected))
    }
    for (const c of corpus.unknownKeys) {
        it('unknown key: ' + c.name, () => expect(requestKeyOf(c.load, (t) => t, c.scope)).toBe(c.expected))
    }

    for (const c of corpus.merges) {
        it('merge: ' + c.name, () => {
            const result = mergeLoaded({ ...c, editedSince: new Set(c.editedSince) } as never)
            expect(normal(result)).toEqual(c.expected)
        })
    }

    for (const c of corpus.saveGates) it('save gate: ' + c.name, () => expect(saveGate(c.parts)).toEqual(c.expected))
    it('save texts', () => {
        const t = corpus.saveTexts
        expect([SAVE_REFUSED_TEXT(t.label), SAVE_NOT_AVAILABLE_TEXT(t.label), STALE_TEXT]).toEqual([t.failed, t.refused, t.stale])
    })
    for (const c of corpus.batchIds) it('batch ids: ' + c.name, () => expect(batchIdsOf(j(c, 'rows'), c.rowKey)).toBe(c.expected))

    for (const c of corpus.batchMatches) {
        it('batch match: ' + c.name, () => {
            const matched = matchBatch(j(c, 'answer'), c.batch)
            if (c.expected === null) return expect(matched).toBeNull()
            expect(j(c, 'rows').map((row: Json) => batchCellValue(matched!, row, batchRowKeyOf(c.batch)))).toEqual(c.expected)
        })
    }

    const toldOf = (a: CellAnswer) => (a.ok ? a.value : a.refused ? { refused: a.message } : a.stale ? { stale: a.message } : { failed: a.message })
    for (const c of corpus.proxiedBatchMatches) {
        it('proxied batch match: ' + c.name, () => {
            const matched = matchProxiedBatch(c.answer)
            if (c.expected === null) return expect(matched).toBeNull()
            expect(c.rows.map((row: Json) => batchCellValue(matched!, row, c.rowKey))).toEqual(c.expected)
        })
    }
    for (const c of corpus.queue) {
        it('queue: ' + c.name, async () => {
            const started: string[] = []
            const pending = new Map<string, (a: CellAnswer) => void>()
            const told: unknown[] = []
            const queue = new CellQueue((key) => {
                started.push(key)
                return new Promise((resolve) => pending.set(key, resolve))
            }, (key, a) => {
                told.push([key, toldOf(a)])
                if (key === c.throwOn) throw new Error('listener bug')
            }, c.limit, c.timeoutMs)
            const settle = () => new Promise((r) => setTimeout(r, 0))
            for (const op of c.ops) {
                if (op.want) queue.want(op.want)
                else if (op.retry) queue.retry(op.retry)
                else if (op.clearWaiting) queue.clearWaiting()
                else if (op.dispose) queue.dispose()
                else if (op.reset) queue.reset()
                else if (op.answer) {
                    const resolve = pending.get(op.answer)!
                    pending.delete(op.answer)
                    resolve('ok' in op ? { ok: true, value: op.ok }
                        : { ok: false, refused: 'refuse' in op, stale: 'stale' in op, message: op.fail ?? op.refuse ?? op.stale })
                    await settle()
                } else if (op.wait) {
                    await new Promise((r) => setTimeout(r, op.wait))
                } else if (op.expect) {
                    if (op.expect.started) expect(started).toEqual(op.expect.started)
                    if (op.expect.told) expect(told).toEqual(op.expect.told)
                    for (const [k, v] of Object.entries(op.expect.known ?? {})) expect(toldOf(queue.known(k)!)).toEqual(v)
                }
            }
        })
    }

    for (const c of corpus.paths) it('path: ' + c.name, () => expect(normal(pathOf(c.value, c.path)) ?? null).toEqual(c.expected))
    for (const c of corpus.keyTexts) it('key text: ' + c.name, () => expect(keyText(j(c, 'value'))).toBe(c.expected))
    for (const c of corpus.resolve) it('resolve: ' + c.name, () => expect(resolveSource(c.source, c.catalogue)).toEqual(c.expected))

    for (const c of corpus.cellKeys) {
        it('cell key: ' + c.name, () => {
            const keyOf = (side: Json) => {
                const table = { ...c.rendered, ...(side.rendered ?? {}) }
                const render = (t: string) => (t in table ? table[t] : t)
                return cellKeyOf('orders', side.columnId, side.load, side.load.source, j(side, 'row'), side.rowId, side.state, render, side.generation ?? 0)
            }
            expect(keyOf(c.a) === keyOf(c.b)).toBe(c.equal)
        })
    }

    for (const c of corpus.cellValues) {
        it('cell value: ' + c.name, () => expect(c.sources.map((s: Json) => cellValueOf(c.answer, s))).toEqual(c.expected))
    }

    for (const c of corpus.proxied) {
        it('proxied: ' + c.name, () => {
            const source = c.load.source ?? c.load.batch.source
            const { reads } = readsOf(c.load, source)
            if (c.expected.reads) expect(reads).toEqual(c.expected.reads)
            if (c.expected.cell) expect(cellCallParameters(c.listingId, c.columnId, c.row, reads)).toEqual(c.expected.cell)
            if (c.expected.batch) expect(batchCallParameters(c.listingId, c.columnId, c.rows, reads)).toEqual(c.expected.batch)
        })
    }
    for (const c of corpus.stateChanges) it('state change: ' + c.origin, () => expect(countsAsStateChange(c.origin)).toBe(c.counts))
    for (const c of corpus.proxiedAnswers) it('proxied answer: ' + JSON.stringify(c.answer), () => expect(unwrapProxied(c.answer)).toEqual(c.expected))
    for (const c of corpus.staleGuard) {
        it('stale guard: ' + c.name, () => {
            const guard = new StaleGuard()
            expect(c.ops.map((op: string) => (op === 'auto' ? guard.autoReload() : (guard.userReloaded(), null)))).toEqual(c.expected)
        })
    }
    for (const c of corpus.batchUrls) {
        it('batch url: ' + c.name, () => {
            const ids = batchIdsOf(c.rows, c.rowKey)
            expect(batchTemplateOf(c.template, ids, (t) => interpolateUrl(t, c.state) ?? t)).toBe(c.expected)
        })
    }
    for (const c of corpus.batchKeys) {
        it('batch key: ' + c.name, () => {
            const keyOf = (side: Json) => batchKeyOf('orders', 'c', side.load, resolveSource(side.load.batch.source, c.catalogue), side.rows, side.state,
                (t) => interpolateUrl(t, side.state) ?? t, side.generation ?? 0)
            expect(keyOf(c.a) === keyOf(c.b)).toBe(c.equal)
        })
    }
    for (const c of corpus.reruns.mayStart) it('rerun may start: ' + c.actionInFlight, () => expect(rerunMayStart(c.actionInFlight)).toBe(c.expected))
    for (const c of corpus.reruns.verdicts) it('rerun verdict: ' + c.rerunsSoFar, () => expect(rerunVerdict(c.rerunsSoFar)).toBe(c.expected))
    for (const c of corpus.fetchAnswers) {
        it('fetch answer: ' + c.name, () => {
            const answer = answerOfFetch(c.http, c.appData)
            expect(answer).toEqual(c.expected)
            expect(partStatusOf(answer)).toBe(c.status)
        })
    }
    for (const c of corpus.sealOrigins) it('seal origin: ' + c.name, () => expect(columnSealOrigin(c.parts)).toBe(c.expected))
    for (const c of corpus.sourceTemplateTexts) it('source text: ' + c.name, () => expect(sourceTemplateText(c.source)).toBe(c.expected))

    for (const c of placeholders.cases) {
        it('placeholder: ' + c.name, () => expect(placeholderOf(c.type, j(c, "load"), c.cell === true)).toEqual(c.expected))
    }

    it('turns: only the latest answer counts', () => {
        const turns = new Turns()
        const first = turns.next()
        const second = turns.next()
        expect(turns.isLatest(first)).toBe(false)
        expect(turns.isLatest(second)).toBe(true)
    })
})
