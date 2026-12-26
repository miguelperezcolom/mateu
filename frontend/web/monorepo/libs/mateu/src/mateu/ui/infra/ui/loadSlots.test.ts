import { describe, expect, it } from 'vitest'
import { DeferredParts, type PartDef } from './deferredPartsHost.ts'
import { DeferredColumns } from './deferredColumns.ts'
import { LoadSlots, MAX_CONCURRENT_CELLS, type LoadSource } from './deferredParts.ts'

/**
 * A page's parts and its listings' cells share ONE set of slots (bug 7 of the Vaadin ↔ Java run):
 * at most four loads in flight on the page, so two of the browser's six connections per host stay
 * free and a Save or a page change never queues behind slow cells.
 */
const tick = () => new Promise((r) => setTimeout(r, 0))

type Pending = { url: string, resolve: (v: unknown) => void }

function page(slots: LoadSlots, partCount: number, rowCount: number) {
    const sent: Pending[] = []
    const fetchOf = (url: string) => new Promise((resolve) => { sent.push({ url, resolve }) })
    let state: Record<string, unknown> = {}
    let baseline: Record<string, unknown> = {}
    const defs: PartDef[] = Array.from({ length: partCount }, (_v, i) => ({
        id: 'p' + i, label: 'P' + i, editable: false, type: 'Card', load: { source: { url: '/part/' + i }, into: ['v' + i] },
    }))
    const parts = new DeferredParts({
        slots, resolve: (s) => s, render: (t) => t, state: () => state, baseline: () => baseline,
        apply: (s, b) => { state = s; baseline = b },
        direct: (source: LoadSource) => fetchOf(source.url ?? ''),
        proxied: () => Promise.resolve({ http: 200, appData: null }),
        action: () => Promise.resolve({ ok: true, state: {} }),
        actionInFlight: () => false, onChange: () => {}, schedule: (run) => queueMicrotask(run),
    })
    parts.sync(defs)
    const columns = new DeferredColumns({
        slots, listingId: 'orders', columns: [{ id: 'customer', load: { source: { url: '/c/${row.cid}' } } }],
        resolve: (s) => s, render: (t, row) => t.replace('${row.cid}', String(row?.['cid'] ?? '')), state: () => ({}),
        direct: (source: LoadSource, row) => fetchOf((source.url ?? '').replace('${row.cid}', String(row?.['cid'] ?? ''))),
        proxied: () => Promise.resolve({ http: 200, appData: null }),
        onChange: () => {}, reloadRows: () => {}, rowIdOf: (_r, i) => String(i), schedule: (run) => queueMicrotask(run),
    })
    const rows = Array.from({ length: rowCount }, (_v, i) => ({ cid: i }))
    return { parts, columns, rows, sent, get state() { return state },
        answer: async (url: string, value: unknown) => { const i = sent.findIndex((p) => p.url === url); sent.splice(i, 1)[0].resolve(value); await tick() } }
}

describe('the page\'s load slots', () => {
    it('are four', () => {
        expect(MAX_CONCURRENT_CELLS).toBe(4)
        expect(new LoadSlots().limit).toBe(4)
    })

    it('parts and cells together: never more than four in flight; each answer lets the next one go', async () => {
        const slots = new LoadSlots()
        const p = page(slots, 3, 10)
        p.parts.afterPaint()
        p.columns.setRows(p.rows)
        await tick()
        expect(p.sent.map((s) => s.url)).toEqual(['/part/0', '/part/1', '/part/2', '/c/0'])
        expect(slots.inFlight).toBe(4)
        await p.answer('/part/1', 'x')
        expect(p.sent).toHaveLength(4)
        expect(slots.inFlight).toBe(4)
        expect(p.state.v1).toBe('x')
        await p.answer('/c/0', 'C0')
        expect(p.sent.map((s) => s.url)).toContain('/c/2')
    })

    it('a disposed view gives its slots back at once; what it was waiting for is never sent', async () => {
        const slots = new LoadSlots()
        const a = page(slots, 0, 10)
        a.columns.setRows(a.rows)
        await tick()
        expect(slots.inFlight).toBe(4)
        a.columns.dispose()
        expect(slots.inFlight).toBe(0)
        const b = page(slots, 2, 0)
        b.parts.afterPaint()
        await tick()
        expect(b.sent.map((s) => s.url)).toEqual(['/part/0', '/part/1'])
        expect(a.sent.map((s) => s.url)).toEqual(['/c/0', '/c/1', '/c/2', '/c/3'])
    })

    it('cells of a page no longer shown that were still waiting are not sent when a slot frees', async () => {
        const slots = new LoadSlots()
        const p = page(slots, 4, 3)
        p.parts.afterPaint()
        p.columns.setRows(p.rows)
        await tick()
        expect(p.sent.map((s) => s.url)).toEqual(['/part/0', '/part/1', '/part/2', '/part/3'])
        p.columns.setRows([{ cid: 7 }])
        await p.answer('/part/0', 'x')
        expect(p.sent.map((s) => s.url)).toEqual(['/part/1', '/part/2', '/part/3', '/c/7'])
    })
})
