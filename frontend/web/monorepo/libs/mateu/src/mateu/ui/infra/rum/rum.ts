/**
 * Real User Monitoring — opt-in, server-decided, sampled per tab (design/rum.md).
 *
 * Nothing happens until an answer of the page's own backend carries `X-Mateu-Rum: sample=…;traces=…`
 * (the server's `mateu.rum.enabled`). Then the tab rolls ONCE (kept in sessionStorage, so a reload
 * keeps the decision) whether it reports. An unsampled tab — and every tab of an app without RUM —
 * installs no observer, no listener and no timer.
 *
 * A sampled tab measures:
 *  - Web Vitals (vitals.ts), reported once, when the page is hidden;
 *  - each foreground action and route load: user input → answer → applied → next paint, split into
 *    network and render (`startActionTiming`, called by the transport);
 *  - long tasks;
 * and, with `traces=1`, gives every Mateu request a fresh W3C `traceparent` (traceContext.ts) — the
 * server's span joins that trace, and the RUM report and any client-error report carry the same id.
 *
 * Reports go in batches to `POST <baseUrl>/mateu/v3/client-metrics` with the client-log sender
 * (fetch keepalive WITH the Bearer; sendBeacon only as a last resort on pagehide without a token):
 * every 10 s or 30 events, and when the page is hidden. At most 200 events a minute leave the page;
 * an answer saying there is no endpoint (404/405…) turns it off for the page. Nothing in a report is
 * text the user typed: routes are templated (routeTemplate.ts), action ids are the app's own names.
 */
import { clientLogSender, endpointIsMissing, storedAuthHeaders, type ClientLogSend } from '@infra/http/clientErrorReporter.ts'
import { rendererName } from '@infra/http/rendererIdentity.ts'
import { newTraceparent as freshTraceparent } from '@infra/rum/traceContext.ts'
import { routeTemplateOf } from '@infra/rum/routeTemplate.ts'
import { createVitalsCollector, VITAL_OBSERVATIONS, type EntryLike, type VitalName } from '@infra/rum/vitals.ts'

export const RUM_HEADER = 'X-Mateu-Rum'
export const CLIENT_METRICS_PATH = '/mateu/v3/client-metrics'
export const RUM_STORAGE_KEY = 'mateu.rum'

const FLUSH_EVERY_MS = 10000
const FLUSH_AT_EVENTS = 30
const MAX_EVENTS_PER_BODY = 50
const MAX_EVENTS_PER_MINUTE = 200
/** An input this close before a request is what started it. */
const INPUT_WINDOW_MS = 1000

export interface RumConfig {
    sample: number
    traces: boolean
}

/** `sample=0.1;traces=1` → the config; anything unreadable → undefined (= off). */
export const parseRumHeader = (value: string | undefined | null): RumConfig | undefined => {
    if (!value || typeof value !== 'string') return undefined
    const fields = new Map<string, string>()
    for (const part of value.split(';')) {
        const eq = part.indexOf('=')
        if (eq > 0) fields.set(part.slice(0, eq).trim().toLowerCase(), part.slice(eq + 1).trim())
    }
    const sample = Number(fields.get('sample'))
    if (!fields.has('sample') || !Number.isFinite(sample)) return undefined
    return { sample: Math.max(0, Math.min(1, sample)), traces: fields.get('traces') === '1' }
}

/** A header from axios' AxiosHeaders, a fetch Headers or a plain object. */
export const headerOf = (headers: unknown, name: string): string | undefined => {
    if (!headers || typeof headers !== 'object') return undefined
    const h = headers as { get?: (n: string) => unknown } & Record<string, unknown>
    let value: unknown
    if (typeof h.get === 'function') {
        try { value = h.get(name) } catch { value = undefined }
    }
    if (value === undefined || value === null) {
        const key = Object.keys(h).find((k) => k.toLowerCase() === name.toLowerCase())
        value = key ? h[key] : undefined
    }
    return typeof value === 'string' ? value : undefined
}

/** Only same-origin, like client-log: another origin would get neither our token nor CORS. */
export const clientMetricsEndpointOf = (base: string | undefined, origin: string | undefined): string | null => {
    const b = base ?? ''
    if (/^https?:\/\//i.test(b) && (!origin || b.indexOf(origin) !== 0)) return null
    return b.replace(/\/+$/, '') + CLIENT_METRICS_PATH
}

export type ActionOutcome = 'ok' | 'error' | 'cancelled'

export interface ActionTiming {
    /** The traceparent its requests carry (undefined without `traces=1`). */
    readonly traceparent?: string
    /** The answer arrived (network over, render begins). */
    answered(): void
    /** The answer was applied (or failed): measured at the next paint. Only the first call counts. */
    settle(outcome: ActionOutcome): void
}

export interface RumEvent {
    t: 'vital' | 'action' | 'longtask'
    [key: string]: unknown
}

export interface StorageLike {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
}

export interface RumDeps {
    send: ClientLogSend
    endpoint: () => string | null
    renderer?: () => string
    /** Monotonic clock, in the same time base as Event.timeStamp (performance.now()). */
    now?: () => number
    /** Wall clock, epoch ms. */
    epochNow?: () => number
    random?: () => number
    storage?: StorageLike | null
    schedule?: (fn: () => void, ms: number) => unknown
    cancel?: (handle: unknown) => void
    /** Calls back once the browser has painted the current DOM (rAF, then a task). */
    nextPaint?: (fn: () => void) => void
    /** Observes one entry type; a no-op where unsupported. */
    observe?: (type: string, options: Record<string, unknown>, onEntries: (entries: readonly EntryLike[]) => void) => void
    /** Adds a passive listener on window ('window') or document ('document'). */
    listen?: (target: 'window' | 'document', type: string, handler: (e: Event) => void) => void
    isHidden?: () => boolean
    newTraceparent?: () => string
}

export interface RumController {
    /** A Mateu answer's `X-Mateu-Rum` value (undefined when it had none). */
    configure(header: string | undefined): void
    /** Whether this tab reports. */
    active(): boolean
    /** A fresh traceparent for a Mateu request, when this tab propagates traces. */
    traceparent(): string | undefined
    startAction(input: { actionId: string, route: string, background?: boolean }): ActionTiming | undefined
    /** The page is going away or hidden: vitals out, queue flushed. */
    hide(): void
    flush(final?: boolean): void
    pending(): readonly RumEvent[]
    isDisabled(): boolean
}

const round = (ms: number) => Math.max(0, Math.round(ms * 10) / 10)

const defaultNextPaint = (fn: () => void) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(fn, 0))
    else setTimeout(fn, 0)
}

const defaultObserve: NonNullable<RumDeps['observe']> = (type, options, onEntries) => {
    try {
        const PO = (globalThis as { PerformanceObserver?: typeof PerformanceObserver }).PerformanceObserver
        if (!PO || !(PO.supportedEntryTypes ?? []).includes(type)) return
        const observer = new PO((list) => onEntries(list.getEntries() as unknown as EntryLike[]))
        observer.observe({ type, ...options } as PerformanceObserverInit)
    } catch {
        // an observer the browser refuses measures nothing — never breaks the page
    }
}

export const createRumController = (deps: RumDeps): RumController => {
    const now = deps.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()))
    const epochNow = deps.epochNow ?? (() => Date.now())
    const random = deps.random ?? Math.random
    const schedule = deps.schedule ?? ((fn: () => void, ms: number) => setTimeout(fn, ms))
    const cancel = deps.cancel ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>))
    const nextPaint = deps.nextPaint ?? defaultNextPaint
    const observe = deps.observe ?? defaultObserve
    const renderer = deps.renderer ?? (() => 'vaadin')
    const makeTraceparent = deps.newTraceparent ?? (() => freshTraceparent())

    let config: RumConfig | undefined
    let decided = false
    let sampled = false
    let disabled = false
    let queue: RumEvent[] = []
    let sentAt: number[] = []
    let dropped = 0
    let timer: unknown = null
    let lastInputAt = -Infinity
    let landingRoute: string | undefined
    let currentRoute = '/'
    let vitalsReported = false
    const vitals = createVitalsCollector()

    const decide = (c: RumConfig): boolean => {
        // one roll per tab and rate: a reload keeps it, a new rate rolls again
        try {
            const stored = deps.storage?.getItem(RUM_STORAGE_KEY)
            if (stored) {
                const parsed = JSON.parse(stored) as { rate?: number, sampled?: boolean }
                if (parsed.rate === c.sample && typeof parsed.sampled === 'boolean') return parsed.sampled
            }
        } catch {
            // unreadable storage: roll
        }
        const rolled = c.sample > 0 && random() < c.sample
        try { deps.storage?.setItem(RUM_STORAGE_KEY, JSON.stringify({ rate: c.sample, sampled: rolled })) } catch { /* in memory only */ }
        return rolled
    }

    const enqueue = (event: RumEvent) => {
        if (disabled || !sampled) return
        queue.push(event)
        if (queue.length >= FLUSH_AT_EVENTS) flush(false)
        else if (timer === null) timer = schedule(() => { timer = null; flush(false) }, FLUSH_EVERY_MS)
    }

    const reportVitals = () => {
        if (vitalsReported) return
        vitalsReported = true
        const values = vitals.values()
        const route = landingRoute ?? currentRoute
        for (const name of ['TTFB', 'FCP', 'LCP', 'CLS', 'INP'] as VitalName[]) {
            const value = values[name]
            if (value === undefined) continue
            enqueue({ t: 'vital', name, value: name === 'CLS' ? Math.round(value * 10000) / 10000 : round(value), route })
        }
    }

    const activate = () => {
        for (const { type, options } of VITAL_OBSERVATIONS) observe(type, options, (entries) => vitals.add(entries))
        observe('longtask', { buffered: true }, (entries) => {
            for (const e of entries) enqueue({ t: 'longtask', route: currentRoute, value: round(e.duration ?? 0) })
        })
        const onInput = (e: Event) => {
            const at = typeof e?.timeStamp === 'number' && e.timeStamp > 0 ? e.timeStamp : now()
            lastInputAt = at
            vitals.input()
        }
        deps.listen?.('window', 'pointerdown', onInput)
        deps.listen?.('window', 'keydown', onInput)
        deps.listen?.('window', 'submit', onInput)
        deps.listen?.('document', 'visibilitychange', () => { if (deps.isHidden?.()) hide() })
        deps.listen?.('window', 'pagehide', () => hide())
    }

    const configure = (header: string | undefined) => {
        if (decided || disabled) return
        const parsed = parseRumHeader(header)
        if (!parsed) return
        config = parsed
        decided = true
        sampled = decide(parsed)
        if (sampled) activate()
    }

    const hide = () => {
        if (!sampled || disabled) return
        vitals.hidden()
        reportVitals()
        flush(true)
    }

    const flush = (final = false) => {
        try {
            if (timer !== null) { cancel(timer); timer = null }
            if (disabled || !queue.length) return
            const url = deps.endpoint()
            if (!url) { queue = []; return }
            const t = epochNow()
            sentAt = sentAt.filter((s) => t - s < 60000)
            const room = Math.max(0, MAX_EVENTS_PER_MINUTE - sentAt.length)
            const out = queue.slice(0, room)
            dropped += queue.length - out.length
            queue = []
            for (let i = 0; i < out.length; i += MAX_EVENTS_PER_BODY) {
                const events = out.slice(i, i + MAX_EVENTS_PER_BODY)
                events.forEach(() => sentAt.push(t))
                const body: Record<string, unknown> = { v: 1, renderer: renderer(), events }
                if (dropped) { body.dropped = dropped; dropped = 0 }
                let sent: Promise<number | undefined> | number | undefined
                try { sent = deps.send(url, JSON.stringify(body), { final }) } catch { sent = undefined }
                Promise.resolve(sent).then((status) => {
                    if (endpointIsMissing(status)) { disabled = true; queue = [] }
                }, () => { /* a lost batch is not retried */ })
            }
        } catch {
            // measuring can never break the page
        }
    }

    const traceparent = () => (sampled && !disabled && config?.traces ? makeTraceparent() : undefined)

    const startAction = ({ actionId, route, background }: { actionId: string, route: string, background?: boolean }): ActionTiming | undefined => {
        if (!sampled || disabled || background) return undefined
        const sent = now()
        const start = sent - lastInputAt <= INPUT_WINDOW_MS && lastInputAt <= sent ? lastInputAt : sent
        const startEpoch = epochNow() - (sent - start)
        const template = routeTemplateOf(route)
        const tp = traceparent()
        let answeredAt: number | undefined
        let settled = false
        return {
            traceparent: tp,
            answered: () => { if (answeredAt === undefined) answeredAt = now() },
            settle: (outcome) => {
                if (settled) return
                settled = true
                nextPaint(() => {
                    const paintedAt = now()
                    const answer = answeredAt ?? paintedAt
                    if (actionId === '') {
                        currentRoute = template
                        if (landingRoute === undefined) landingRoute = template
                    }
                    const event: RumEvent = {
                        t: 'action', route: template, action: actionId,
                        total: round(paintedAt - start), network: round(answer - sent), render: round(paintedAt - answer),
                        outcome, start: Math.round(startEpoch),
                    }
                    if (tp) event.traceparent = tp
                    enqueue(event)
                })
            },
        }
    }

    return {
        configure,
        active: () => sampled && !disabled,
        traceparent,
        startAction,
        hide,
        flush,
        pending: () => queue,
        isDisabled: () => disabled,
    }
}

// ── the page's controller ────────────────────────────────────────────────────────────────────────

let page: RumController | null = null
let pageOrigin: string | undefined

/** Hooks the page (idempotent, first top-level `<mateu-ui>` wins, like client-log): costs nothing until a header turns RUM on. */
export const installRum = (baseUrl: string | undefined): RumController | null => {
    if (page || typeof window === 'undefined') return page
    pageOrigin = window.location?.origin
    page = createRumController({
        send: clientLogSender(storedAuthHeaders),
        endpoint: () => clientMetricsEndpointOf(baseUrl, pageOrigin),
        renderer: () => rendererName(),
        storage: (() => { try { return window.sessionStorage } catch { return null } })(),
        listen: (target, type, handler) => {
            const t = target === 'window' ? window : document
            t.addEventListener(type, handler, { capture: true, passive: true })
        },
        isHidden: () => document.visibilityState === 'hidden',
    })
    return page
}

/** Whether a URL is the page's own origin (a relative one is). */
const ownOrigin = (uri: string): boolean => !/^https?:\/\//i.test(uri) || (!!pageOrigin && uri.indexOf(pageOrigin) === 0)

/** Every Mateu answer passes its headers here: the first `X-Mateu-Rum` of the page's own backend decides. */
export const noteRumHeaders = (uri: string, headers: unknown): void => {
    if (!page || !ownOrigin(uri)) return
    page.configure(headerOf(headers, RUM_HEADER))
}

/** A fresh traceparent for a Mateu request of this tab, or undefined (RUM off, unsampled, traces=0). */
export const rumTraceparent = (): string | undefined => page?.traceparent()

/** Times one action (undefined when this tab does not report, or for a background call). */
export const startActionTiming = (input: { actionId: string, route: string, background?: boolean }): ActionTiming | undefined =>
    page?.startAction(input)

/** For tests: replaces (or clears) the page's controller. */
export const setRumController = (controller: RumController | null, origin?: string) => {
    page = controller
    pageOrigin = origin
}
