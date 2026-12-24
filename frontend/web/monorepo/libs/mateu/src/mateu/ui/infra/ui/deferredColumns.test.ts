import { describe, expect, it } from 'vitest'
import { DeferredColumns, type DeferredColumnsOptions } from './deferredColumns.ts'
import type { LoadSource } from './deferredParts.ts'

const tick = () => new Promise((r) => setTimeout(r, 0))

function harness(over: Partial<DeferredColumnsOptions> = {}) {
    const calls: string[] = []
    const pending: { url: string, resolve: (v: unknown) => void, reject: (e: unknown) => void }[] = []
    let changes = 0
    let reloads = 0
    const columns = DeferredColumnsTestColumns
    const controller = new DeferredColumns({
        listingId: 'orders',
        columns,
        resolve: (s) => s,
        render: (t, row) => t.replace(/\$\{row\.(\w+)\}/g, (_m, k) => String(row?.[k] ?? '')),
        state: () => ({}),
        direct: (source: LoadSource, row, ids) => new Promise((resolve, reject) => {
            const url = ids !== null ? (source.url ?? '').replace('${ids}', ids) : (source.url ?? '').replace(/\$\{row\.(\w+)\}/g, (_m, k) => String(row?.[k] ?? ''))
            calls.push(url)
            pending.push({ url, resolve, reject })
        }),
        proxied: () => Promise.resolve({ http: 200, appData: { _restfetch: { found: true, value: 'P' } } }),
        onChange: () => { changes++ },
        reloadRows: () => { reloads++ },
        rowIdOf: (_row, i) => String(i),
        schedule: (run) => queueMicrotask(run),
        ...over,
    })
    const answer = async (url: string, value: unknown) => {
        const i = pending.findIndex((p) => p.url === url)
        pending.splice(i, 1)[0].resolve(value)
        await tick()
    }
    const fail = async (url: string, status: number) => {
        const i = pending.findIndex((p) => p.url === url)
        pending.splice(i, 1)[0].reject(Object.assign(new Error('HTTP ' + status), { status }))
        await tick()
    }
    return { controller, calls, answer, fail, changes: () => changes, reloads: () => reloads }
}

const DeferredColumnsTestColumns = [{ id: 'customer', load: { source: { url: '/c/${row.cid}', valuePath: 'name' } } }]

describe('DeferredColumns', () => {
    const rows = [{ cid: 1 }, { cid: 2 }, { cid: 1 }, { cid: 3 }]

    it('shows the rows first, then fills each cell as its answer comes, equal requests once', async () => {
        const h = harness()
        h.controller.setRows(rows)
        expect(h.controller.cell(rows[0], 'customer')).toEqual({ kind: 'loading' })
        expect(h.calls).toEqual(['/c/1', '/c/2', '/c/3'])
        await h.answer('/c/2', { name: 'Bo' })
        expect(h.controller.cell(rows[1], 'customer')).toEqual({ kind: 'value', value: 'Bo' })
        expect(h.controller.cell(rows[0], 'customer')).toEqual({ kind: 'loading' })
        await h.answer('/c/1', { name: 'Ana' })
        expect(h.controller.cell(rows[0], 'customer')).toEqual({ kind: 'value', value: 'Ana' })
        expect(h.controller.cell(rows[2], 'customer')).toEqual({ kind: 'value', value: 'Ana' })
    })

    it('a failed cell fails alone and retries alone; a 403 from the service is refused', async () => {
        const h = harness()
        h.controller.setRows(rows)
        await h.fail('/c/1', 500)
        await h.fail('/c/2', 403)
        await h.answer('/c/3', { name: 'Cy' })
        expect(h.controller.cell(rows[0], 'customer').kind).toBe('failed')
        expect(h.controller.cell(rows[1], 'customer').kind).toBe('refused')
        expect(h.controller.cell(rows[3], 'customer')).toEqual({ kind: 'value', value: 'Cy' })
        h.controller.retry(rows[0], 'customer')
        expect(h.calls.filter((u) => u === '/c/1')).toHaveLength(2)
        await h.answer('/c/1', { name: 'Ana' })
        expect(h.controller.cell(rows[2], 'customer')).toEqual({ kind: 'value', value: 'Ana' })
    })

    it('asks at most four at a time (two of the browser\'s six connections stay free)', async () => {
        const many = Array.from({ length: 10 }, (_v, i) => ({ cid: i }))
        const h = harness()
        h.controller.setRows(many)
        await tick()
        expect(h.calls).toHaveLength(4)
        await h.answer('/c/0', { name: 'x' })
        await tick()
        expect(h.calls).toHaveLength(5)
    })

    it('tells the renderer once per tick, not once per cell', async () => {
        const h = harness()
        h.controller.setRows(rows)
        await tick()
        const before = h.changes()
        await Promise.all([h.answer('/c/1', { name: 'a' }), h.answer('/c/2', { name: 'b' })])
        expect(h.changes() - before).toBeLessThanOrEqual(2)
    })

    it('a batch is one request per page, matched back by key', async () => {
        const h = harness({ columns: [{ id: 'customer', load: { batch: { source: { url: '/c?ids=${ids}' }, key: 'id', rowKey: 'cid', valuePath: 'name' } } }] })
        h.controller.setRows(rows)
        expect(h.calls).toEqual(['/c?ids=1,2,3'])
        await h.answer('/c?ids=1,2,3', [{ id: 1, name: 'Ana' }, { id: 3, name: 'Cy' }])
        expect(rows.map((r) => h.controller.cell(r, 'customer'))).toEqual([
            { kind: 'value', value: 'Ana' }, { kind: 'value', value: null }, { kind: 'value', value: 'Ana' }, { kind: 'value', value: 'Cy' }])
    })

    it('a stale proxied answer reloads the rows by itself once, then waits for the user', async () => {
        const h = harness({
            columns: [{ id: 'customer', load: { source: { ref: 'c', proxy: true }, reads: ['row.cid'] } }],
            proxied: () => Promise.resolve({ http: 200, appData: { _restfetchError: { status: 409, reason: 'stale', message: 'x' } } }),
        })
        h.controller.setRows(rows)
        await tick(); await tick()
        expect(h.controller.cell(rows[0], 'customer').kind).toBe('stale')
        expect(h.reloads()).toBe(1)
        h.controller.setRows(rows)
        await tick(); await tick()
        expect(h.reloads()).toBe(1)
        h.controller.userReload()
        expect(h.reloads()).toBe(2)
    })

    it('a proxied cell shows the envelope value', async () => {
        const h = harness({ columns: [{ id: 'customer', load: { source: { ref: 'c', proxy: true }, reads: ['row.cid'] } }] })
        h.controller.setRows(rows)
        await tick(); await tick()
        expect(h.controller.cell(rows[0], 'customer')).toEqual({ kind: 'value', value: 'P' })
    })
})

describe('a queued cell the state moved past (should-fix 8)', () => {
    it('is not sent with the new state under the old key: the cells end in the state they show', async () => {
        const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
        let state: Record<string, unknown> = { cur: 'EUR' }
        const open: { url: string, ok: () => void }[] = []
        const r = (t: string, row: any) => t.replace('${row.id}', String(row?.id)).replace('${state.cur}', String(state.cur))
        const d = new DeferredColumns({ listingId: 'l', columns: [{ id: 'p', load: { source: { url: '/p/${row.id}/${state.cur}' } } }],
            resolve: (x: any) => x, render: r, state: () => state, onChange: () => {}, reloadRows: () => {}, rowIdOf: (x: any) => String(x.id), limit: 1,
            proxied: async () => ({ http: 200, appData: null }),
            direct: (src: any, row: any) => { const url = r(src.url!, row); return new Promise((ok) => open.push({ url, ok: () => ok(url) })) } } as any)
        const rows = [{ id: 1 }, { id: 2 }]
        d.setRows(rows); state = { cur: 'USD' }; d.stateChanged('user')
        for (let i = 0; i < 6; i++) { open.shift()?.ok(); await tick(2) }
        state = { cur: 'EUR' }; d.stateChanged('user')
        for (let i = 0; i < 6; i++) { open.shift()?.ok(); await tick(2) }
        expect(rows.map((x) => (d.cell(x, 'p') as { value?: unknown }).value)).toEqual(['/p/1/EUR', '/p/2/EUR'])
    })
})
