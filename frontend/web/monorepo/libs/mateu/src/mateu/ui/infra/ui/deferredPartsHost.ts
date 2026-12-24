/**
 * The parts of a page that load after it (`load` on a component, Mateu 3.4): one controller per
 * page (a mateu-component), shared by every web renderer. It applies the frozen rules of
 * deferredParts.ts — the request key, reloads, turns, the merge, action loads one at a time with
 * the page seal, the save gate — and tells the renderer when a part's view changed.
 *
 * No DOM, no Lit: the renderer gives the state, the I/O (a direct fetch, the proxied
 * `__restfetch__`, the action leg) and a scheduler; tests drive it with plain functions.
 */
import {
    answerOfFetch, countsAsStateChange, FETCH_TIMEOUT_MS, intoKeys, unlimitedSlots, type LoadSlots, mergeLoaded, PAGE_SEAL, partStatusOf,
    RELOAD_DEBOUNCE_MS, reloads, requestKeyOf, rerunMayStart, rerunVerdict, saveGate, TIMEOUT_TEXT, Turns,
    type CellAnswer, type LoadDto, type LoadSource, type PartStatus, type SaveGate, type StateChangeOrigin,
} from './deferredParts.ts'
import { directAnswer } from './deferredColumns.ts'

/** A part with a `load`, as the renderer found it in the page's tree. */
export interface PartDef {
    id: string
    load: LoadDto
    /** Its component type (the placeholder's shape). */
    type?: string
    /** What the user calls it (the save gate's texts). */
    label: string
    /** Whether it holds fields the user can edit (only those gate a save). */
    editable: boolean
}

/** What a part shows now. `reloading`: loaded content kept under a small spinner. */
export interface PartView {
    status: PartStatus
    message?: string
    reloading: boolean
}

/** How an action load ended: its answer's state (the page's new values and `_pageSeal`), or not. */
export type ActionLoadAnswer =
    | { ok: true, state: Record<string, unknown> }
    | { ok: false, refused: boolean, message: string }

export interface DeferredPartsOptions {
    resolve: (source: LoadSource) => LoadSource
    /** Renders a template over the page's current state (url-aware where it is a url). */
    render: (template: string) => string
    state: () => Record<string, unknown>
    /** The clean baseline (what the page counts as unchanged). */
    baseline: () => Record<string, unknown>
    /** Writes a merge: the new state and baseline, and the keys it wrote. Never through the value-changed path. */
    apply: (state: Record<string, unknown>, baseline: Record<string, unknown>, written: readonly string[]) => void
    /** A direct source's raw answer; rejects with `{status}` (0 = transport). */
    direct: (resolved: LoadSource) => Promise<unknown>
    /** `__restfetch__` with `_sourceKind: part`: the HTTP status and the increment's appData. */
    proxied: (partId: string) => Promise<{ http: number, appData: Record<string, unknown> | null }>
    /** The action leg: the ordinary silent background run, `_load: <partId>`. */
    action: (partId: string, actionId: string) => Promise<ActionLoadAnswer>
    /** Whether an ordinary action of the page (not a load) has been sent and not settled. */
    actionInFlight: () => boolean
    /** Some part's view changed: draw again. Called at most once per `schedule` tick. */
    onChange: () => void
    /** The texts it shows (chrome texts, translated by the renderer). */
    texts?: { failed?: string, notAvailable?: string }
    schedule?: (run: () => void) => void
    timeoutMs?: number
    debounceMs?: number
    /** The page's load slots, shared with its listings' cells (none: no limit, as before). */
    slots?: LoadSlots
}

interface Part {
    def: PartDef
    status: PartStatus
    message?: string
    reloading: boolean
    hasValue: boolean
    turns: Turns
    /** The key of the request last made (null: never asked). */
    key: string | null
    reruns: number
    /** A rerun waits for the page's actions to settle. */
    rerunWaiting: boolean
    /** How many times it was asked for by this controller. */
    asked: number
    debounce?: ReturnType<typeof setTimeout>
    settled: (() => void)[]
}

/** How many times a save waits for its parts to settle before it is refused. */
const GATE_ROUNDS = 8

const withTimeout = <T>(p: Promise<T>, ms: number, timedOut: () => T): Promise<T> => new Promise((resolve) => {
    const t = setTimeout(() => resolve(timedOut()), ms)
    p.then((v) => { clearTimeout(t); resolve(v) }, () => { clearTimeout(t); resolve(timedOut()) })
})

export class DeferredParts {
    private readonly parts = new Map<string, Part>()
    private readonly o: DeferredPartsOptions
    private readonly timeoutMs: number
    private readonly debounceMs: number
    private readonly schedule: (run: () => void) => void
    private changeScheduled = false
    private disposed = false
    /** One counter of the user's edits; each key remembers the edit that last touched it. */
    private editSeq = 0
    private readonly lastEdit = new Map<string, number>()
    /** Action loads run one at a time per page, in order. */
    private actionChain: Promise<void> = Promise.resolve()

    private readonly slots: LoadSlots
    private readonly held = new Set<() => void>()
    /** See {@link holdForFirstLoad}. */
    private readonly heldFirst = new Set<string>()

    constructor(options: DeferredPartsOptions) {
        this.o = options
        this.slots = options.slots ?? unlimitedSlots()
        this.timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS
        this.debounceMs = options.debounceMs ?? RELOAD_DEBOUNCE_MS
        this.schedule = options.schedule ?? queueMicrotask
    }

    /** The parts now in the page's tree: new ones start idle, gone ones are forgotten. */
    sync(defs: readonly PartDef[]): void {
        const ids = new Set(defs.map((d) => d.id))
        for (const [id, p] of this.parts) if (!ids.has(id)) { clearTimeout(p.debounce); this.parts.delete(id) }
        for (const def of defs) {
            const known = this.parts.get(def.id)
            if (known) { known.def = def; continue }
            this.parts.set(def.id, { def, status: 'idle', reloading: false, hasValue: false, turns: new Turns(), key: null,
                reruns: 0, rerunWaiting: false, asked: 0, settled: [] })
        }
    }

    /**
     * Parts that were loaded for this same view and record before the controller was made again
     * (the element re-attached, or the server redrew the view in place with their values): they
     * count as loaded, with what they asked for now as their key, and are not asked for again.
     */
    keepLoaded(ids: readonly string[]): void {
        for (const id of ids) {
            const p = this.parts.get(id)
            if (!p || p.status !== 'idle') continue
            p.status = 'loaded'
            p.hasValue = true
            p.key = this.keyOf(p)
        }
        this.changed()
    }

    /**
     * Keys an answer set (or the user typed and the answer said back) when this controller was made for a new
     * drawing (A19): the FIRST load of each part, asked because of the redraw, does not write them; a later one (the
     * key it reads changed, `reloadAfter`, Retry) does.
     */
    holdForFirstLoad(keys: readonly string[]): void {
        keys.forEach((k) => this.heldFirst.add(k))
    }

    /** Keys an answer set: a load asked before it never writes them (a later one may). */
    setByAnswer(keys: readonly string[]): void {
        if (keys.length) this.userEdited(keys)
    }

    /**
     * Parts an answer settled (A19: all their keys set by it): loaded with what the state holds; a load of theirs
     * still on its way is dropped.
     */
    settledByAnswer(ids: readonly string[]): void {
        for (const id of ids) {
            const p = this.parts.get(id)
            if (!p) continue
            p.turns.next()
            clearTimeout(p.debounce)
            p.debounce = undefined
            p.status = 'loaded'
            p.message = undefined
            p.reloading = false
            p.rerunWaiting = false
            p.hasValue = true
            p.key = this.keyOf(p)
            this.settle(p)
        }
    }

    /** Parts an answer made doubtful (A19: a default where a value was sent, the record unknown): asked again. */
    askAgain(ids: readonly string[]): void {
        for (const id of ids) {
            const p = this.parts.get(id)
            if (!p) continue
            p.reruns = 0
            p.hasValue = false
            this.request(p)
        }
    }

    /** The parts loaded now (what a controller made again for the same view and record keeps). */
    loadedIds(): string[] {
        return [...this.parts.values()].filter((p) => p.status === 'loaded' || p.hasValue).map((p) => p.def.id)
    }

    has(id: string): boolean {
        return this.parts.has(id)
    }

    view(id: string): PartView | undefined {
        const p = this.parts.get(id)
        return p && { status: p.status, message: p.message, reloading: p.reloading }
    }

    /** After the page is painted: every idle part that loads `afterPaint` (the default). */
    afterPaint(): void {
        for (const p of this.parts.values()) if (p.status === 'idle' && p.def.load.on !== 'shown') this.request(p)
    }

    /** A part with `on: shown` came into view. */
    shown(id: string): void {
        const p = this.parts.get(id)
        if (p && p.status === 'idle') this.request(p)
    }

    /** The user's Retry (also starts the rerun count again). */
    retry(id: string): void {
        const p = this.parts.get(id)
        if (!p) return
        p.reruns = 0
        this.request(p)
    }

    /** The user changed these keys (the value-changed path): a late answer never overwrites them. */
    userEdited(keys: readonly string[]): void {
        this.editSeq++
        for (const k of keys) this.lastEdit.set(k, this.editSeq)
    }

    /** The page's state changed: parts whose request changed load again (debounced). */
    stateChanged(origin: StateChangeOrigin): void {
        const counted = countsAsStateChange(origin)
        for (const p of this.parts.values()) {
            if (p.key === null) continue
            if (reloads(p.def.load, p.key, this.keyOf(p), null, counted)) this.debounced(p)
        }
    }

    /** An action of the page succeeded: parts with it in `reloadAfter` load again. */
    actionSucceeded(actionId: string): void {
        for (const p of this.parts.values()) {
            if (p.key !== null && reloads(p.def.load, p.key, p.key, actionId)) this.request(p)
        }
    }

    /** The page's ordinary actions settled: reruns that were waiting start. */
    actionsSettled(): void {
        if (!rerunMayStart(this.o.actionInFlight())) return
        for (const p of this.parts.values()) if (p.rerunWaiting) { p.rerunWaiting = false; this.request(p) }
    }

    /** The save gate now (see {@link saveGate}). */
    gate(): SaveGate {
        return saveGate([...this.parts.values()].map((p) => ({ id: p.def.id, label: p.def.label, editable: p.def.editable,
            // a reload that is due (debounced), running or waiting to rerun: what is shown is about to change
            status: p.rerunWaiting || p.reloading || p.debounce !== undefined ? 'pending' : p.status })))
    }

    /**
     * Before a save: asks for idle editable parts (without showing them), waits for pending ones,
     * and answers the gate once nothing is left to wait for: `go` or `refuse`.
     */
    async gateSave(): Promise<Extract<SaveGate, { kind: 'go' } | { kind: 'refuse' }> | { kind: 'cancelled' }> {
        for (let round = 0; round < GATE_ROUNDS; round++) {
            if (this.disposed) return { kind: 'cancelled' }
            const g = this.gate()
            if (g.kind === 'go' || g.kind === 'refuse') return g
            for (const id of g.ids) {
                const p = this.parts.get(id)
                // idle (never asked) or a reload still in its debounce: asked for now
                if (p && (g.kind === 'load' || p.debounce !== undefined)) this.request(p)
            }
            await Promise.all(g.ids.map((id) => this.settledOnce(id)))
        }
        if (this.disposed) return { kind: 'cancelled' }
        const g = this.gate()
        if (g.kind === 'go' || g.kind === 'refuse') return g
        // still not settled after every round: refused, never sent with a part that isn't there
        const p = this.parts.get(g.ids[0])
        return { kind: 'refuse', id: g.ids[0], label: p?.def.label ?? '', reason: 'failed' }
    }

    dispose(): void {
        this.disposed = true
        for (const p of this.parts.values()) { clearTimeout(p.debounce); p.settled.splice(0).forEach((f) => f()) }
        this.held.forEach((release) => release())
        this.held.clear()
    }

    /**
     * Runs one load request in one of the page's slots (shared with its cells); its time limit runs
     * from when it is sent. Null when it is no longer wanted once its slot comes: not sent at all.
     */
    private inSlot<T>(send: () => Promise<T>, wanted: () => boolean, timedOut: () => T): Promise<T | null> {
        return new Promise<T | null>((resolveSlot) => this.slots.take((release) => {
            this.held.add(release)
            const done = () => { this.held.delete(release); release() }
            if (this.disposed || !wanted()) { done(); resolveSlot(null); return }
            let sent: Promise<T>
            try { sent = send() } catch { sent = Promise.reject(new Error('send failed')) }
            resolveSlot(withTimeout(sent, this.timeoutMs, timedOut).finally(done))
        }))
    }

    private settledOnce(id: string): Promise<void> {
        const p = this.parts.get(id)
        if (!p || this.disposed || (p.status !== 'pending' && !p.rerunWaiting && !p.reloading)) return Promise.resolve()
        return new Promise((resolve) => p.settled.push(resolve))
    }

    private keyOf(p: Part): string {
        const load = p.def.load
        const resolved = load.source ? { ...load, source: this.o.resolve(load.source) } : load
        return requestKeyOf(resolved, this.o.render, { state: this.o.state() })
    }

    private debounced(p: Part): void {
        clearTimeout(p.debounce)
        p.debounce = setTimeout(() => { p.debounce = undefined; if (!this.disposed) this.request(p) }, this.debounceMs)
    }

    private changed(): void {
        if (this.changeScheduled || this.disposed) return
        this.changeScheduled = true
        this.schedule(() => {
            this.changeScheduled = false
            if (!this.disposed) this.o.onChange()
        })
    }

    private request(p: Part): void {
        if (this.disposed) return
        clearTimeout(p.debounce)
        p.debounce = undefined
        const load = p.def.load
        const turn = p.turns.next()
        p.asked++
        p.key = this.keyOf(p)
        if (p.hasValue) p.reloading = true
        else { p.status = 'pending'; p.message = undefined }
        this.changed()
        const sentSeq = this.editSeq
        const timedOut = (): CellAnswer => ({ ok: false, refused: false, message: TIMEOUT_TEXT })
        if (typeof load.action === 'string' && load.action) {
            const actionId = load.action
            this.actionChain = this.actionChain.then(async () => {
                if (this.disposed || !p.turns.isLatest(turn)) return
                const sentSeal = this.o.state()[PAGE_SEAL]
                const answer = await this.inSlot(() => this.o.action(p.def.id, actionId), () => p.turns.isLatest(turn),
                    (): ActionLoadAnswer => ({ ok: false, refused: false, message: TIMEOUT_TEXT }))
                if (!answer) return
                const cell: CellAnswer = answer.ok ? { ok: true, value: answer.state } : answer
                this.answered(p, turn, cell, sentSeq, true, typeof sentSeal === 'string' ? sentSeal : null)
            })
            return
        }
        const source = load.source ? this.o.resolve(load.source) : null
        if (!source) { this.answered(p, turn, { ok: false, refused: false, message: 'No source.' }, sentSeq, false, null); return }
        const send = (): Promise<CellAnswer> => source.proxy
            ? this.o.proxied(p.def.id).then(({ http, appData }) => answerOfFetch(http, appData))
            : directAnswer(() => this.o.direct(source))
        void this.inSlot(send, () => p.turns.isLatest(turn), timedOut).then((answer) => {
            if (answer) this.answered(p, turn, answer, sentSeq, false, null, !!source.proxy)
        })
    }

    private answered(p: Part, turn: number, answer: CellAnswer, sentSeq: number, fromAction: boolean,
        sentPageSeal: string | null, proxied = false): void {
        if (this.disposed || !p.turns.isLatest(turn) || this.parts.get(p.def.id) !== p) return
        p.reloading = false
        if (!answer.ok) {
            p.status = partStatusOf(answer)
            p.message = p.status === 'refused' ? (this.o.texts?.notAvailable ?? answer.message) : answer.message
            return this.settle(p)
        }
        const editedSince = new Set([...this.lastEdit].filter(([, seq]) => seq > sentSeq).map(([k]) => k))
        // the first load after a redraw doesn't write what the redraw's answer settled (A19)
        if (p.asked === 1) this.heldFirst.forEach((k) => editedSince.add(k))
        const merged = mergeLoaded({
            state: this.o.state(), baseline: this.o.baseline(), answer: answer.value, resultPath: p.def.load.resultPath,
            into: intoKeys(p.def.load, p.def.id), editedSince, fromAction, proxied, editable: p.def.editable,
            sentPageSeal, actionInFlight: fromAction && this.o.actionInFlight(),
        })
        if (merged.rerun) {
            if (rerunVerdict(p.reruns) === 'rerun') {
                p.reruns++
                p.status = p.hasValue ? p.status : 'pending'
                if (rerunMayStart(this.o.actionInFlight())) this.request(p)
                else { p.rerunWaiting = true; this.changed() }
                return
            }
            p.status = 'failed'
            p.message = this.o.texts?.failed ?? 'This part couldn\'t be loaded.'
            return this.settle(p)
        }
        if (merged.missing) {
            p.status = 'failed'
            p.message = this.o.texts?.failed ?? 'This part couldn\'t be loaded.'
            return this.settle(p)
        }
        p.reruns = 0
        p.status = 'loaded'
        p.message = undefined
        p.hasValue = true
        if (merged.written.length) this.o.apply(merged.state, merged.baseline, merged.written)
        this.settle(p)
    }

    private settle(p: Part): void {
        p.settled.splice(0).forEach((f) => f())
        this.changed()
    }
}
