import { describe, expect, it } from 'vitest'
import { DeferredParts, type ActionLoadAnswer, type DeferredPartsOptions, type PartDef } from './deferredPartsHost.ts'
import type { LoadSource } from './deferredParts.ts'

const tick = () => new Promise((r) => setTimeout(r, 0))

function harness(defs: PartDef[], over: Partial<DeferredPartsOptions> = {}) {
    let state: Record<string, unknown> = { customerId: 7 }
    let baseline: Record<string, unknown> = { ...state }
    let inFlight = false
    let changes = 0
    const direct: { url: string, resolve: (v: unknown) => void, reject: (e: unknown) => void }[] = []
    const actions: { id: string, resolve: (a: ActionLoadAnswer) => void }[] = []
    const render = (t: string) => t.replace(/\$\{state\.(\w+)\}/g, (_m, k) => String(state[k] ?? ''))
    const parts = new DeferredParts({
        resolve: (s) => s,
        render,
        state: () => state,
        baseline: () => baseline,
        apply: (s, b) => { state = s; baseline = b },
        direct: (source: LoadSource) => new Promise((resolve, reject) => { direct.push({ url: render(source.url ?? ''), resolve, reject }) }),
        proxied: () => Promise.resolve({ http: 200, appData: { _restfetch: { found: true, value: 'P' } } }),
        action: (_part, id) => new Promise((resolve) => { actions.push({ id, resolve }) }),
        actionInFlight: () => inFlight,
        onChange: () => { changes++ },
        schedule: (run) => queueMicrotask(run),
        debounceMs: 5,
        ...over,
    })
    parts.sync(defs)
    return {
        parts, direct, actions,
        get state() { return state }, set state(s) { state = s },
        get baseline() { return baseline },
        get changes() { return changes },
        setInFlight: (v: boolean) => { inFlight = v },
        answer: async (url: string, value: unknown) => {
            const i = direct.findIndex((d) => d.url === url)
            direct.splice(i, 1)[0].resolve(value)
            await tick()
        },
        fail: async (url: string, status: number) => {
            const i = direct.findIndex((d) => d.url === url)
            direct.splice(i, 1)[0].reject(Object.assign(new Error('HTTP ' + status), { status }))
            await tick()
        },
    }
}

const card: PartDef = { id: 'customer', label: 'Customer', editable: false, type: 'Card',
    load: { source: { url: '/customers/${state.customerId}' }, resultPath: 'name', into: ['customerName'] } }
const editable: PartDef = { id: 'address', label: 'Address', editable: true, type: 'FormSection',
    load: { source: { url: '/addresses/${state.customerId}' }, into: ['street', 'city'] } }

describe('DeferredParts', () => {
    it('the page first, then the part: pending, then loaded into its key with the baseline moved', async () => {
        const h = harness([card])
        expect(h.parts.view('customer')?.status).toBe('idle')
        h.parts.afterPaint()
        expect(h.parts.view('customer')?.status).toBe('pending')
        await h.answer('/customers/7', { name: 'Alba Ferrer' })
        expect(h.parts.view('customer')?.status).toBe('loaded')
        expect(h.state['customerName']).toBe('Alba Ferrer')
        expect(h.baseline['customerName']).toBe('Alba Ferrer')
    })

    it('on: shown waits until shown', async () => {
        const h = harness([{ ...card, load: { ...card.load, on: 'shown' } }])
        h.parts.afterPaint()
        expect(h.direct).toHaveLength(0)
        h.parts.shown('customer')
        expect(h.direct).toHaveLength(1)
    })

    it('failed with Retry; refused says not available', async () => {
        const h = harness([card], { texts: { notAvailable: 'Not available.' } })
        h.parts.afterPaint()
        await h.fail('/customers/7', 500)
        expect(h.parts.view('customer')?.status).toBe('failed')
        h.parts.retry('customer')
        await h.fail('/customers/7', 403)
        expect(h.parts.view('customer')).toMatchObject({ status: 'refused', message: 'Not available.' })
    })

    it('reloads when its request changes (debounced), keeping the content under a spinner', async () => {
        const h = harness([card])
        h.parts.afterPaint()
        await h.answer('/customers/7', { name: 'Alba' })
        h.state = { ...h.state, customerId: 8 }
        h.parts.stateChanged('user')
        h.parts.stateChanged('user')
        await new Promise((r) => setTimeout(r, 20))
        expect(h.direct.map((d) => d.url)).toEqual(['/customers/8'])
        expect(h.parts.view('customer')).toMatchObject({ status: 'loaded', reloading: true })
        await h.answer('/customers/8', { name: 'Bruno' })
        expect(h.state['customerName']).toBe('Bruno')
    })

    it('a late answer is dropped; a key the user edited since the request is never overwritten', async () => {
        const h = harness([editable])
        h.parts.afterPaint()
        h.parts.userEdited(['street'])
        await h.answer('/addresses/7', { street: 'Old', city: 'Palma' })
        expect(h.state['street']).toBeUndefined()
        expect(h.state['city']).toBe('Palma')
    })

    it('reloadAfter: an action\'s success loads it again', async () => {
        const h = harness([{ ...card, load: { ...card.load, reloadAfter: ['save'] } }])
        h.parts.afterPaint()
        await h.answer('/customers/7', { name: 'A' })
        h.parts.actionSucceeded('other')
        expect(h.direct).toHaveLength(0)
        h.parts.actionSucceeded('save')
        expect(h.direct).toHaveLength(1)
    })

    it('the save gate: an idle editable part is asked for, then go; a failed one refuses', async () => {
        const h = harness([{ ...editable, load: { ...editable.load, on: 'shown' } }])
        const gated = h.parts.gateSave()
        await tick()
        expect(h.direct).toHaveLength(1)
        await h.answer('/addresses/7', { street: 'S', city: 'C' })
        expect(await gated).toEqual({ kind: 'go' })

        const h2 = harness([editable])
        h2.parts.afterPaint()
        await h2.answer('/addresses/7', { street: 'only the street' })
        expect(h2.parts.view('address')?.status).toBe('failed')
        expect(await h2.parts.gateSave()).toMatchObject({ kind: 'refuse', reason: 'failed', label: 'Address' })
    })

    it('action loads: one at a time, the seal pinned; a seal changed in between reruns, at most 3 times', async () => {
        const total: PartDef = { id: 'total', label: 'Total', editable: false, load: { action: 'computeTotal', into: ['total'] } }
        const kpi: PartDef = { id: 'kpi', label: 'KPI', editable: false, load: { action: 'computeKpi', into: ['kpi'] } }
        const h = harness([total, kpi])
        h.state = { ...h.state, _pageSeal: 's1' }
        h.parts.afterPaint()
        await tick()
        expect(h.actions.map((a) => a.id)).toEqual(['computeTotal'])
        h.actions.shift()!.resolve({ ok: true, state: { total: 42, _pageSeal: 's2' } })
        await tick()
        expect(h.state).toMatchObject({ total: 42, _pageSeal: 's2' })
        expect(h.actions.map((a) => a.id)).toEqual(['computeKpi'])
        // a save answered in between: the seal moved, the answer is from before it
        h.state = { ...h.state, _pageSeal: 's3' }
        for (let i = 0; i < 3; i++) {
            const a = h.actions.shift()!
            h.state = { ...h.state, _pageSeal: 's' + (10 + i) }
            a.resolve({ ok: true, state: { kpi: 1, _pageSeal: 'x' } })
            await tick(); await tick()
        }
        expect(h.parts.view('kpi')?.status).toBe('pending')
        const last = h.actions.shift()!
        h.state = { ...h.state, _pageSeal: 's99' }
        last.resolve({ ok: true, state: { kpi: 1 } })
        await tick(); await tick()
        expect(h.parts.view('kpi')?.status).toBe('failed')
        expect(h.state['kpi']).toBeUndefined()
    })

    it('a rerun waits while an ordinary action is in flight', async () => {
        const h = harness([{ id: 'total', label: 'Total', editable: false, load: { action: 'computeTotal', into: ['total'] } }])
        h.parts.afterPaint()
        await tick()
        h.setInFlight(true)
        h.actions.shift()!.resolve({ ok: true, state: { total: 1 } })
        await tick(); await tick()
        expect(h.actions).toHaveLength(0)
        expect(h.parts.gate()).toEqual({ kind: 'go' }) // read-only parts never gate
        h.setInFlight(false)
        h.parts.actionsSettled()
        await tick()
        expect(h.actions).toHaveLength(1)
    })

    it('proxied: the envelope; not found is failed', async () => {
        const h = harness([{ ...card, load: { source: { ref: 'customers', proxy: true }, into: ['customerName'] } }])
        h.parts.afterPaint()
        await tick(); await tick()
        expect(h.state['customerName']).toBe('P')
        const h2 = harness([{ ...card, load: { source: { ref: 'customers', proxy: true }, into: ['customerName'] } }],
            { proxied: () => Promise.resolve({ http: 200, appData: { _restfetch: { found: false } } }) })
        h2.parts.afterPaint()
        await tick(); await tick()
        expect(h2.parts.view('customer')?.status).toBe('failed')
    })

    it('one change notice per tick', async () => {
        const h = harness([card, { ...card, id: 'c2', load: { ...card.load, into: ['x'] } }])
        h.parts.afterPaint()
        await tick()
        expect(h.changes).toBe(1)
    })

    describe('a save and the binding its parts belong to (A18)', () => {
        it('a save waiting on a controller that is disposed ends as cancelled', async () => {
            const h = harness([editable])
            h.parts.afterPaint()
            const gated = h.parts.gateSave()
            h.parts.dispose()
            expect(await gated).toEqual({ kind: 'cancelled' })
        })

        it('a save still waiting after every round is refused, never let through', async () => {
            // each answer changes what the part asks for: it is due again every time it settles
            let h: ReturnType<typeof harness> | undefined = undefined
            const counter: PartDef = { id: 'counter', label: 'Counter', editable: true, type: 'FormSection',
                load: { source: { url: '/n/${state.n}' }, resultPath: 'n', into: ['n'] } }
            h = harness([counter], {
                apply: (s) => { h!.state = s; queueMicrotask(() => h!.parts.stateChanged('server')) },
            })
            h.state = { n: 0 }
            h.parts.afterPaint()
            const gated = h.parts.gateSave()
            for (let i = 0; i < 12 && h.direct.length; i++) await h.answer(h.direct[0].url, { n: i + 1 })
            expect(await gated).toEqual({ kind: 'refuse', id: 'counter', label: 'Counter', reason: 'failed' })
        })

        it('a reload that is due (debounced) makes a save wait, and is asked for at once', async () => {
            const h = harness([editable], { debounceMs: 10_000 })
            h.parts.afterPaint()
            await h.answer('/addresses/7', { street: 'Calle Mayor 1', city: 'Palma' })
            h.state = { ...h.state, customerId: 8 }
            h.parts.stateChanged('user')
            expect(h.parts.gate().kind).toBe('wait')
            const gated = h.parts.gateSave()
            await tick()
            expect(h.direct.map((d) => d.url)).toEqual(['/addresses/8'])
            await h.answer('/addresses/8', { street: 'Avenida 2', city: 'Inca' })
            expect(await gated).toEqual({ kind: 'go' })
            expect(h.state.street).toBe('Avenida 2')
        })

        it('a reload that is running makes a save wait for it', async () => {
            const h = harness([editable])
            h.parts.afterPaint()
            await h.answer('/addresses/7', { street: 'Calle Mayor 1', city: 'Palma' })
            h.parts.retry('address')
            expect(h.parts.view('address')).toMatchObject({ status: 'loaded', reloading: true })
            expect(h.parts.gate().kind).toBe('wait')
        })

        it('parts kept loaded for the same view and record are not asked for again', async () => {
            const h = harness([editable, card])
            h.parts.keepLoaded(['address'])
            h.parts.afterPaint()
            expect(h.parts.view('address')?.status).toBe('loaded')
            expect(h.direct.map((d) => d.url)).toEqual(['/customers/7'])
            // its key is what it asks for now: a change of customer reloads it
            h.state = { ...h.state, customerId: 9 }
            h.parts.stateChanged('user')
            await new Promise((r) => setTimeout(r, 10))
            expect(h.direct.map((d) => d.url)).toContain('/addresses/9')
        })
    })
})
