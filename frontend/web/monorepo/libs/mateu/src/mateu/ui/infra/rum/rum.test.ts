import { describe, expect, it } from 'vitest'
import {
    clientMetricsEndpointOf, createRumController, headerOf, parseRumHeader, RUM_STORAGE_KEY,
    type RumDeps, type StorageLike,
} from './rum'
import { newTraceparent, parseTraceparent } from './traceContext'
import { routeTemplateOf } from './routeTemplate'
import type { EntryLike } from './vitals'

/**
 * RUM in the browser (design/rum.md): off until the server's header says so, one roll per tab,
 * nothing installed when not sampled, action phases split at answer and paint, one traceparent per
 * action, batched sends that stop on a missing endpoint, and no text the user typed in a report.
 */

const memoryStorage = (): StorageLike & { data: Map<string, string> } => {
    const data = new Map<string, string>()
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v) } }
}

interface Harness {
    deps: RumDeps
    clock: { t: number, epoch: number }
    sent: { url: string, body: any, final: boolean }[]
    observed: Map<string, (entries: readonly EntryLike[]) => void>
    listeners: Map<string, (e: Event) => void>
    paints: (() => void)[]
    timers: (() => void)[]
    status: { value: number | undefined }
    storage: ReturnType<typeof memoryStorage>
}

const harness = (over: Partial<RumDeps> = {}): Harness => {
    const clock = { t: 1000, epoch: 1_766_400_000_000 }
    const sent: Harness['sent'] = []
    const observed = new Map<string, (entries: readonly EntryLike[]) => void>()
    const listeners = new Map<string, (e: Event) => void>()
    const paints: (() => void)[] = []
    const timers: (() => void)[] = []
    const status = { value: 204 as number | undefined }
    const storage = memoryStorage()
    let n = 0
    const deps: RumDeps = {
        send: (url, body, { final }) => { sent.push({ url, body: JSON.parse(body), final }); return status.value },
        endpoint: () => '/app/mateu/v3/client-metrics',
        renderer: () => 'vaadin',
        now: () => clock.t,
        epochNow: () => clock.epoch + clock.t,
        random: () => 0.05,
        storage,
        schedule: (fn) => { timers.push(fn); return timers.length },
        cancel: () => undefined,
        nextPaint: (fn) => { paints.push(fn) },
        observe: (type, _options, cb) => { observed.set(type, cb) },
        listen: (target, type, handler) => { listeners.set(target + ':' + type, handler) },
        isHidden: () => true,
        newTraceparent: () => `00-${'a'.repeat(31)}${++n}-${'b'.repeat(16)}-01`,
        ...over,
    }
    return { deps, clock, sent, observed, listeners, paints, timers, status, storage }
}

describe('X-Mateu-Rum', () => {
    it('parses the rate and the trace switch, and nothing else', () => {
        expect(parseRumHeader('sample=0.1;traces=1')).toEqual({ sample: 0.1, traces: true })
        expect(parseRumHeader(' sample = 0.25 ; traces=0')).toEqual({ sample: 0.25, traces: false })
        expect(parseRumHeader('sample=7')).toEqual({ sample: 1, traces: false })
        expect(parseRumHeader('traces=1')).toBeUndefined()
        expect(parseRumHeader('sample=x')).toBeUndefined()
        expect(parseRumHeader(undefined)).toBeUndefined()
    })

    it('is read from axios headers, fetch Headers and plain objects', () => {
        expect(headerOf({ 'x-mateu-rum': 'sample=1' }, 'X-Mateu-Rum')).toBe('sample=1')
        expect(headerOf(new Headers({ 'X-Mateu-Rum': 'sample=1' }), 'X-Mateu-Rum')).toBe('sample=1')
        expect(headerOf(null, 'X-Mateu-Rum')).toBeUndefined()
    })

    it('posts only to the page origin', () => {
        expect(clientMetricsEndpointOf('/app/', 'https://a.example')).toBe('/app/mateu/v3/client-metrics')
        expect(clientMetricsEndpointOf('https://a.example/app', 'https://a.example')).toBe('https://a.example/app/mateu/v3/client-metrics')
        expect(clientMetricsEndpointOf('https://other.example/app', 'https://a.example')).toBeNull()
    })
})

describe('sampling', () => {
    it('does nothing at all without the header (RUM off)', () => {
        const h = harness()
        const rum = createRumController(h.deps)
        rum.configure(undefined)
        expect(rum.active()).toBe(false)
        expect(rum.traceparent()).toBeUndefined()
        expect(rum.startAction({ actionId: 'save', route: '/orders' })).toBeUndefined()
        expect(h.observed.size).toBe(0)
        expect(h.listeners.size).toBe(0)
    })

    it('an unsampled tab installs no observer and no listener', () => {
        const h = harness({ random: () => 0.9 })
        const rum = createRumController(h.deps)
        rum.configure('sample=0.1;traces=1')
        expect(rum.active()).toBe(false)
        expect(h.observed.size).toBe(0)
        expect(h.listeners.size).toBe(0)
        expect(JSON.parse(h.storage.data.get(RUM_STORAGE_KEY)!)).toEqual({ rate: 0.1, sampled: false })
    })

    it('a sampled tab observes vitals and long tasks; the roll survives a reload, a new rate rolls again', () => {
        const h = harness()
        const rum = createRumController(h.deps)
        rum.configure('sample=0.1;traces=1')
        expect(rum.active()).toBe(true)
        expect([...h.observed.keys()]).toEqual(expect.arrayContaining(['largest-contentful-paint', 'layout-shift', 'event', 'paint', 'navigation', 'longtask']))

        const reloaded = createRumController({ ...h.deps, random: () => 0.99 })
        reloaded.configure('sample=0.1;traces=1')
        expect(reloaded.active()).toBe(true)

        const newRate = createRumController({ ...h.deps, random: () => 0.99 })
        newRate.configure('sample=0.5;traces=1')
        expect(newRate.active()).toBe(false)
    })

    it('decides once: a later header changes nothing', () => {
        const h = harness()
        const rum = createRumController(h.deps)
        rum.configure('sample=1;traces=0')
        rum.configure('sample=1;traces=1')
        expect(rum.traceparent()).toBeUndefined()
    })
})

describe('action timing', () => {
    it('measures from the user input to the paint after the answer, split at the answer', () => {
        const h = harness()
        const rum = createRumController(h.deps)
        rum.configure('sample=1;traces=1')
        h.clock.t = 2000
        h.listeners.get('window:pointerdown')!({ timeStamp: 1990 } as Event)
        h.clock.t = 2010
        const timing = rum.startAction({ actionId: 'save', route: 'orders/42' })!
        expect(timing.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
        h.clock.t = 2310
        timing.answered()
        h.clock.t = 2330
        timing.settle('ok')
        timing.settle('error') // only the first counts
        expect(h.paints).toHaveLength(1)
        h.clock.t = 2400
        h.paints[0]()
        expect(rum.pending()).toEqual([{
            t: 'action', route: '/orders/:id', action: 'save', total: 410, network: 300, render: 90,
            outcome: 'ok', start: h.clock.epoch + 1990, traceparent: timing.traceparent,
        }])
    })

    it('without a recent input, the action starts when it is sent (a trigger, a timer)', () => {
        const h = harness()
        const rum = createRumController(h.deps)
        rum.configure('sample=1;traces=0')
        h.listeners.get('window:pointerdown')!({ timeStamp: 100 } as Event)
        h.clock.t = 5000
        const timing = rum.startAction({ actionId: '', route: '/customers' })!
        expect(timing.traceparent).toBeUndefined()
        h.clock.t = 5100
        timing.answered()
        timing.settle('ok')
        h.clock.t = 5150
        h.paints[0]()
        expect(rum.pending()[0]).toMatchObject({ action: '', route: '/customers', total: 150, network: 100, render: 50 })
        expect(rum.pending()[0]).not.toHaveProperty('traceparent')
    })

    it('background calls are not measured', () => {
        const h = harness()
        const rum = createRumController(h.deps)
        rum.configure('sample=1;traces=1')
        expect(rum.startAction({ actionId: 'poll', route: '/', background: true })).toBeUndefined()
    })
})

describe('vitals and long tasks', () => {
    it('reports the vitals once, on hide, under the landing route', () => {
        const h = harness()
        const rum = createRumController(h.deps)
        rum.configure('sample=1;traces=0')
        const load = rum.startAction({ actionId: '', route: '/orders/7' })!
        load.answered(); load.settle('ok'); h.paints[0]()
        h.observed.get('navigation')!([{ entryType: 'navigation', startTime: 0, responseStart: 120.44 }])
        h.observed.get('paint')!([{ entryType: 'paint', name: 'first-contentful-paint', startTime: 800 }])
        h.observed.get('largest-contentful-paint')!([{ entryType: 'largest-contentful-paint', startTime: 1500, renderTime: 1500 }])
        h.observed.get('layout-shift')!([{ entryType: 'layout-shift', startTime: 100, value: 0.05 }])
        h.observed.get('event')!([{ entryType: 'event', startTime: 2000, duration: 180, interactionId: 1 }])
        h.observed.get('longtask')!([{ entryType: 'longtask', startTime: 300, duration: 75 }])
        h.listeners.get('document:visibilitychange')!({} as Event)
        h.listeners.get('window:pagehide')!({} as Event)
        const events = h.sent.flatMap((s) => s.body.events)
        expect(events.filter((e: any) => e.t === 'vital')).toEqual([
            { t: 'vital', name: 'TTFB', value: 120.4, route: '/orders/:id' },
            { t: 'vital', name: 'FCP', value: 800, route: '/orders/:id' },
            { t: 'vital', name: 'LCP', value: 1500, route: '/orders/:id' },
            { t: 'vital', name: 'CLS', value: 0.05, route: '/orders/:id' },
            { t: 'vital', name: 'INP', value: 180, route: '/orders/:id' },
        ])
        expect(events).toContainEqual({ t: 'longtask', route: '/orders/:id', value: 75 })
        expect(h.sent[0].final).toBe(true)
        expect(h.sent[0].body).toMatchObject({ v: 1, renderer: 'vaadin' })
    })
})

describe('sending', () => {
    it('batches: at 30 events, or when the timer fires', () => {
        const h = harness()
        const rum = createRumController(h.deps)
        rum.configure('sample=1;traces=0')
        h.observed.get('longtask')!([{ entryType: 'longtask', startTime: 1, duration: 60 }])
        expect(h.sent).toHaveLength(0)
        expect(h.timers).toHaveLength(1)
        h.timers[0]()
        expect(h.sent).toHaveLength(1)
        h.observed.get('longtask')!(Array.from({ length: 30 }, () => ({ entryType: 'longtask', startTime: 1, duration: 60 })))
        expect(h.sent).toHaveLength(2)
        expect(h.sent[1].body.events).toHaveLength(30)
    })

    it('a missing endpoint (404) turns it off for the page', async () => {
        const h = harness()
        h.status.value = 404
        const rum = createRumController(h.deps)
        rum.configure('sample=1;traces=1')
        h.observed.get('longtask')!([{ entryType: 'longtask', startTime: 1, duration: 60 }])
        rum.flush()
        await Promise.resolve()
        expect(rum.isDisabled()).toBe(true)
        expect(rum.traceparent()).toBeUndefined()
        h.observed.get('longtask')!([{ entryType: 'longtask', startTime: 1, duration: 60 }])
        rum.flush()
        expect(h.sent).toHaveLength(1)
    })

    it('a transient failure (503, 429, 401) does not', async () => {
        for (const code of [503, 429, 401]) {
            const h = harness()
            h.status.value = code
            const rum = createRumController(h.deps)
            rum.configure('sample=1;traces=0')
            h.observed.get('longtask')!([{ entryType: 'longtask', startTime: 1, duration: 60 }])
            rum.flush()
            await Promise.resolve()
            expect(rum.isDisabled()).toBe(false)
        }
    })

    it('caps what leaves the page at 200 events a minute', () => {
        const h = harness()
        const rum = createRumController(h.deps)
        rum.configure('sample=1;traces=0')
        for (let i = 0; i < 10; i++) {
            h.observed.get('longtask')!(Array.from({ length: 30 }, () => ({ entryType: 'longtask', startTime: 1, duration: 60 })))
        }
        expect(h.sent.flatMap((s) => s.body.events)).toHaveLength(200)
        expect(h.sent.every((s) => s.body.events.length <= 50)).toBe(true)
    })
})

describe('privacy', () => {
    it('routes leave the browser templated: no id, no query', () => {
        expect(routeTemplateOf('/orders/42/edit?tab=2')).toBe('/orders/:id/edit')
        expect(routeTemplateOf('customers/3f2504e0-4f89-11d3-9a0c-0305e82c3301')).toBe('/customers/:id')
        expect(routeTemplateOf('/inbox/INV2026X0042')).toBe('/inbox/:id')
        expect(routeTemplateOf('/settings#profile')).toBe('/settings')
        expect(routeTemplateOf('')).toBe('/')
        expect(routeTemplateOf('_no_route')).toBe('/')
    })

    it('a report carries no field value, no user and no URL', () => {
        const h = harness()
        const rum = createRumController(h.deps)
        rum.configure('sample=1;traces=1')
        const timing = rum.startAction({ actionId: 'save', route: '/patients/12345678?name=Ana%20Garcia' })!
        timing.answered(); timing.settle('ok'); h.paints[0]()
        rum.flush()
        const text = JSON.stringify(h.sent)
        expect(text).not.toContain('Ana')
        expect(text).not.toContain('12345678')
        expect(text).not.toContain('?')
    })
})

describe('trace context', () => {
    it('is a valid, sampled W3C traceparent with non-zero random ids', () => {
        const tp = newTraceparent()
        expect(tp).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
        expect(parseTraceparent(tp)).toMatchObject({ sampled: true })
        let calls = 0
        const zeroFirst = (bytes: Uint8Array) => { calls++; return calls === 1 ? bytes.fill(0) : bytes.fill(7) }
        expect(newTraceparent(zeroFirst)).toBe(`00-${'07'.repeat(16)}-${'07'.repeat(8)}-01`)
        expect(parseTraceparent('00-' + '0'.repeat(32) + '-' + 'b'.repeat(16) + '-01')).toBeUndefined()
        expect(parseTraceparent('garbage')).toBeUndefined()
    })
})
