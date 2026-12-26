// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, vi } from 'vitest'
import { html } from 'lit'
import './mateu-component'
import type { MateuComponent } from './mateu-component'
import { setNotifier } from '@application/Notifier.ts'
import { pendingActions } from './pendingActions'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { componentRenderer } from './renderers/ComponentRenderer.ts'
import { renderComponent } from './renderers/renderComponent.ts'
import { resetPageLoadSlots } from './deferredParts.ts'
import { carrying, sentStates } from './echo.ts'

/**
 * Generated sequences (A19): a page with a part that loads an editable key, driven through random orders of loads
 * (late, out of order, failed), answers to actions (state only or redraws; the same record, another one, the record
 * moved in place; with `sameRecord` as Java sends it, or an older server without it), user edits (typed, emptied;
 * before a press and while it waits), parent re-binds, detach/attach and saves. Records are found by `id`, by a key
 * not called `id`, or not at all; the key is a string, an `int` or a `boolean` (Java's unfilled 0 and false).
 *
 * One check, at every save that goes out: for the record on screen, the key is what its source answered, what the
 * user typed on that record, or what an action on that same record (said so by `sameRecord`) set — never another
 * record's value, never a blank (a default) nobody gave; and the record posted is the record on screen.
 */

type El = MateuComponent & Record<string, any>
type Kind = 'id' | 'code' | 'none'
type VType = 'string' | 'int' | 'boolean'

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))

// a small seeded generator: a failing sequence is replayed from its number
const rng = (seed: number) => {
    let x = (seed * 2654435761) >>> 0 || 1
    return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 }
}

componentRenderer.set({ renderClientSideComponent: (c: any, n: any, b: any, st: any, d: any, a: any, ad: any) => html`<span>${n.metadata?.fieldId ? String(st?.[n.metadata.fieldId]) : ''}</span>${(n.children ?? []).map((k: any) => renderComponent(c, k, b, st, d, a, ad))}` } as any)

const calls: { url: string, answer: (status: number, body: unknown) => void }[] = []
const sent: CustomEvent[] = []
const recordSent = (e: Event) => sent.push(e as CustomEvent)

beforeEach(() => {
    resetPageLoadSlots()
    calls.length = 0
    sent.length = 0
    vi.stubGlobal('fetch', vi.fn((url: string) => new Promise<Response>((resolve) => {
        calls.push({ url: String(url), answer: (status, body) => resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })) })
    })))
    setNotifier({ show: () => {} })
    document.addEventListener('server-side-action-requested', recordSent)
})

afterEach(() => {
    document.removeEventListener('server-side-action-requested', recordSent)
    document.body.innerHTML = ''
    pendingActions.reset()
    vi.unstubAllGlobals()
})

let drawings = 0
const field = (id: string) => ({ type: ComponentType.ClientSide, metadata: { type: 'FormField', fieldId: id, label: id }, children: [] })

async function runSequence(seed: number, length: number): Promise<string[]> {
    const r = rng(seed)
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]
    const kind: Kind = pick(['id', 'code', 'none'] as const)
    const vtype: VType = pick(['string', 'int', 'boolean'] as const)
    const oldServer = r() < 0.3
    // a part with one key, or with two (a clear may set only one of them)
    const K = r() < 0.35 ? ['v', 'w'] : ['v']
    const idKey = kind === 'none' ? undefined : kind
    const blank = vtype === 'string' ? null : vtype === 'int' ? 0 : false
    const storedOf = (rec: number, k: string): unknown => kind === 'none'
        ? (vtype === 'string' ? `stored ${k}` : vtype === 'int' ? (k === 'v' ? 4 : 6) : true)
        : (vtype === 'string' ? `stored ${k} ${rec}` : vtype === 'int' ? rec * 2 + (k === 'v' ? 1 : 11) : true)
    const stored = (rec: number) => (K.length === 1 ? storedOf(rec, 'v') : Object.fromEntries(K.map((k) => [k, storedOf(rec, k)])))
    const typed = () => (vtype === 'string' ? pick(['typed a', 'typed b', null]) : vtype === 'int' ? pick([9, 0]) : pick([true, false]))
    const url = kind === 'none' ? 'http://svc/v' : `http://svc/v/\${state.${kind}}`
    // (a drawing may come without the part: its fields are plain, what the answer put there)
    const page = (withPart = true) => ({
        id: `p${++drawings}`, type: ComponentType.ServerSide, serverSideType: 'x.Guest', route: '/guest', triggers: [],
        actions: [{ id: 'save', validationRequired: true }, { id: 'remove' }],
        children: [...(withPart ? [{ id: 'vPart', type: ComponentType.ClientSide, load: { source: { url }, into: K },
            metadata: { type: 'FormSection', title: 'V' }, children: K.map(field) }] : K.map(field)), field('name')],
    })
    const recordState = (rec: number): Record<string, unknown> => ({ ...(idKey ? { [idKey]: String(rec) } : {}), name: `name ${rec}`,
        ...Object.fromEntries(K.map((k) => [k, blank])) })

    // the model: the record on screen, and what may be saved for it
    let R = 1
    // the drawings, as the client numbers them: a state answer to a request from an older one is dropped
    let drawing = 0
    const fresh = (rec: number) => Object.fromEntries(K.map((k) => [k, new Set<string>([JSON.stringify(storedOf(rec, k))])]))
    let allowed: Record<string, Set<string>> = fresh(1)
    const moveTo = (rec: number) => { R = rec; allowed = fresh(rec) }
    const log: string[] = [`seed ${seed}: kind=${kind} ${K.join('+')}:${vtype} ${oldServer ? 'old server' : 'sameRecord'}`]
    const replies: { label: string, apply: () => void }[] = []
    let snapshots: Record<string, unknown>[] = []
    // a key no part loads: whatever the last answer that was read said, or the parent bound
    // (a parent binding an older state may put its value back, or the element may defend what the server said)
    let expectName = new Set<unknown>([recordState(1).name])

    const el = document.createElement('mateu-component') as El
    el.id = 'guest'; el.route = '/guest'; el.consumedRoute = '_empty'
    el.component = page() as any; el.state = recordState(1); el.data = {}
    document.body.appendChild(el)
    await el.updateComplete
    await tick(60)
    let checked = 0
    // saves sent and ended (a page without identity sends the next action once the one before ended)
    const savesSent = () => sent.filter((e) => e.detail.actionId === 'save').length
    let openSaves = 0
    // the record each real press of `remove` was made on; the record each one was sent for
    const removePresses: number[] = []
    const removeSentFor: (number | 'gone')[] = []
    const onSent = (e: Event) => {
        if ((e as CustomEvent).detail.actionId !== 'remove') return
        removeSentFor.push(R)
    }
    document.addEventListener('server-side-action-requested', onSent)
    let partless = false
    const check = () => {
        const saves = sent.filter((e) => e.detail.actionId === 'save').map((e) => e.detail.componentState as Record<string, unknown>)
        // a press is sent at most once, and only for the record it was pressed on (presses go in order; dropped
        // ones are skipped: each sent one matches a press made on the same record)
        let p = 0
        for (const rec of removeSentFor) {
            while (p < removePresses.length && removePresses[p] !== rec) p++
            if (p >= removePresses.length) throw new Error(`remove sent for record ${rec}, never pressed there (pressed on ${removePresses.join(', ')})`)
            p++
        }
        if (removeSentFor.length > removePresses.length) throw new Error('remove sent more times than pressed')
        for (; checked < saves.length; checked++) {
            const body = saves[checked]
            log.push(`  SAVE ${JSON.stringify(body)}  (record ${R}, allowed ${K.map((k) => k + ': ' + [...allowed[k]].join(' | ')).join('; ')})`)
            if (idKey && body[idKey] !== String(R)) throw new Error(`saved record ${String(body[idKey])}, the screen shows ${R}`)
            for (const k of K) if (!allowed[k].has(JSON.stringify(body[k] ?? null))) throw new Error(`saved ${k}=${JSON.stringify(body[k])} for record ${R}`)
            if (!expectName.has(body.name)) throw new Error(`saved name=${JSON.stringify(body.name)}, the last answer read said ${[...expectName].map((x) => JSON.stringify(x)).join(' | ')}`)
        }
    }

    for (let step = 0; step < length; step++) {
        const roll = r()
        const view = el.deferredPartView('vPart')
        if (roll < 0.3 && calls.length) {
            const c = calls.splice(Math.floor(r() * calls.length), 1)[0]
            const rec = Number(c.url.match(/\/v\/(\d+)/)?.[1] ?? R)
            if (r() < 0.12) { log.push(`land FAIL ${c.url}`); c.answer(500, { error: 'down' }) }
            else { log.push(`land ${c.url} → ${JSON.stringify(stored(rec))}`); c.answer(200, stored(rec)) }
            await tick(8)
        } else if (roll < 0.4 && view?.status === 'loaded') {
            const value = typed()
            const k = pick(K)
            log.push(`edit ${k}=${JSON.stringify(value)}`)
            ;(el.valueChangedListener as EventListener)(new CustomEvent('value-changed', { detail: { fieldId: k, value } }))
            allowed[k].add(JSON.stringify(value ?? null))
            await tick(5)
        } else if (roll < 0.43 && view?.status === 'failed') {
            log.push('retry'); el.retryDeferredPart('vPart'); await tick(5)
        } else if (roll < 0.6) {
            // a button: Java builds the answer from what the request sent
            // (a slow action and a redraw of the same record come up more often: the late answer between them is a case)
            const what = pick(['clearVoid', 'clearThis', 'touchVoid', 'touchThis', 'touchThis', 'other', 'nextVoid', 'nextThis', 'calc', 'calc'] as const)
            const sentState = JSON.parse(JSON.stringify(el.state ?? {})) as Record<string, unknown>
            const carried = sentStates(el, el.state, {})
            const sentRecord = R
            const sentDrawing = drawing
            const target = pick([1, 2, 3].filter((x) => x !== sentRecord))
            const identityBefore = idKey ? sentState[idKey] : undefined
            let state: Record<string, unknown>
            let redraw = what.endsWith('This') || what === 'other'
            let sameRecord: boolean | undefined
            const cleared = pick(K)
            if (what === 'clearVoid' || what === 'clearThis') { state = { ...sentState, [cleared]: blank }; sameRecord = identityBefore ? true : undefined }
            else if (what === 'touchVoid' || what === 'touchThis') { state = { ...sentState }; sameRecord = identityBefore ? true : undefined }
            // a slow action on this record that sets a key no part loads
            else if (what === 'calc') { state = { ...sentState, name: `CALCULATED ${step}` }; sameRecord = identityBefore ? true : undefined }
            else if (what === 'other') {
                // another object: its keys unfilled, or set by a field initializer (`int nights = 1`)
                state = recordState(target)
                if (r() < 0.4) for (const k of K) state[k] = vtype === 'string' ? 'initial' : vtype === 'int' ? 1 : true
                sameRecord = false
            }
            else {
                // the record moved in place, in the same object
                state = { ...sentState, ...recordState(target) }
                // a state-only move the client can't see (no identity, or one not called `id` from a server without
                // `sameRecord`) that echoes the key is A19's known limit (T34): not generated
                if (kind === 'none' || (oldServer && kind !== 'id')) redraw = true
                sameRecord = identityBefore ? false : undefined
            }
            if (oldServer) sameRecord = undefined
            const moves = what === 'other' || what.startsWith('next')
            const clears = what.startsWith('clear')
            const label = `${what}${moves ? '→' + target : ''}${what.startsWith('clear') ? ' ' + cleared : ''} (sent ${K.map((k) => k + '=' + JSON.stringify(sentState[k])).join(' ')}, record ${sentRecord})`
            log.push(`press ${label}`)
            // the client knows a redraw is the same record by `sameRecord`, or by the same non-empty id on both sides
            const known = sameRecord !== undefined ? sameRecord
                : kind === 'id' && !!identityBefore && state.id === identityBefore
            replies.push({ label, apply: () => {
                if (!redraw && sentDrawing !== drawing && partless) {
                    // a drawing without parts applies a late answer as 3.3.2 did (the drop is the parts' rule): not generated
                    log.push('    (not delivered: the drawing on screen has no parts)')
                    return
                }
                if (!redraw && sentDrawing !== drawing) {
                    el.applyFragment(carrying({ targetComponentId: el.id, state, action: 'Replace', ...(sameRecord === undefined ? {} : { sameRecord }) } as any, carried))
                    log.push('    (from an older drawing: dropped)')
                    return
                }
                const anotherRecord = moves && (redraw || sameRecord === false || kind !== 'none')
                // a new record number: another record, a late answer from another one, or a redraw not known as the same
                if (sentDrawing !== drawing || anotherRecord || (redraw && !known)) drawing++
                expectName = new Set([state.name])
                // the record the answer draws (a late redraw draws its own request's record again)
                const drawn = moves ? target : sentRecord
                if (drawn !== R) { moveTo(drawn); snapshots = [] }
                const withPart = !redraw ? !partless : r() > 0.15
                partless = !withPart
                el.applyFragment(carrying({ targetComponentId: el.id, state, component: redraw ? page(withPart) : undefined, action: 'Replace',
                    ...(sameRecord === undefined ? {} : { sameRecord }) } as any, carried))
                if (clears && sameRecord === true) allowed[cleared].add(JSON.stringify(blank))
                if (!withPart) { log.push('    (drawn without the part)'); for (const k of K) allowed[k].add(JSON.stringify(state[k] ?? null)) }
                if (redraw && r() < 0.2) {
                    // the parent binds another record in the same tick, before the element updates
                    const other = pick([1, 2, 3].filter((x) => x !== R))
                    log.push(`    parent binds record ${other} in the same tick`)
                    // (as a parent does: its component and the record's state; a state alone is an older copy the
                    // element defends what the server said against)
                    el.component = page() as any
                    el.state = recordState(other)
                    partless = false
                    drawing++
                    moveTo(other); snapshots = []
                    expectName = new Set([recordState(other).name])
                }
            } })
            await tick(2)
            if (what === 'calc' && r() < 0.6) {
                // while the slow action runs, another action redraws this same record and answers first
                const now = JSON.parse(JSON.stringify(el.state ?? {})) as Record<string, unknown>
                const nowCarried = sentStates(el, el.state, {})
                const id = idKey ? now[idKey] : undefined
                const said = oldServer ? undefined : id ? true : undefined
                const knownNow = said !== undefined ? said : kind === 'id' && !!id
                log.push(`press touchThis and answer it at once (sent ${K.map((k) => k + '=' + JSON.stringify(now[k])).join(' ')}, record ${R})`)
                if (!knownNow) drawing++
                expectName = new Set([now.name])
                partless = false
                el.applyFragment(carrying({ targetComponentId: el.id, state: now, component: page(), action: 'Replace',
                    ...(said === undefined ? {} : { sameRecord: said }) } as any, nowCarried))
                await tick(60)
            }
        } else if (roll < 0.75 && replies.length) {
            const reply = replies.splice(Math.floor(r() * replies.length), 1)[0]
            log.push(`answer ${reply.label}`)
            reply.apply()
            await tick(60)
        } else if (roll < 0.8 && snapshots.length) {
            log.push('parent re-binds an older state')
            el.state = { ...pick(snapshots) }
            expectName.add(el.state.name)
            await tick(10)
        } else if (roll < 0.83) {
            log.push('moved in the page')
            const box = document.createElement('div'); document.body.appendChild(box); box.appendChild(el)
            await tick(60)
        } else if (openSaves < savesSent() && r() < 0.35) {
            // a save sent ends (it answers nothing): what waited for it may go
            log.push('a save ends'); openSaves++
            el.dispatchEvent(new CustomEvent('backend-succeeded-event', { detail: { actionId: 'save' } }))
            await tick(10)
        } else if (r() < 0.08) {
            // something unrelated ends badly (a listing's search, a part's action load): no press waited for it
            const what = pick(['search', 'loadPart'])
            log.push(`${what} fails`)
            el.dispatchEvent(new CustomEvent(pick(['backend-failed-event', 'backend-cancelled-event']), { detail: { actionId: what } }))
            await tick(10)
        } else if (r() < 0.3) {
            // a second action pressed for real (it may wait for a run of a record without identity): when it is sent,
            // it must be for the record it was pressed on
            log.push(`press remove for real (record ${R})`)
            removePresses.push(R)
            el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId: 'remove' }, bubbles: true, composed: true }))
            await tick(5)
            if (r() < 0.5) { log.push('  …it ends'); el.dispatchEvent(new CustomEvent('backend-succeeded-event', { detail: { actionId: 'remove' } })); await tick(10) }
        } else {
            const twice = r() < 0.25
            log.push(twice ? 'save, pressed twice' : 'save')
            el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId: 'save' }, bubbles: true, composed: true }))
            if (twice) el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId: 'save' }, bubbles: true, composed: true }))
            await tick(5)
        }
        if (r() < 0.3) snapshots.push({ ...(el.state ?? {}) })
        try { check() } catch (e) { log.push(`  ✗ ${(e as Error).message}`); document.removeEventListener('server-side-action-requested', onSent); return log }
    }
    // the end: what was sent ends, a last save, everything lands, every waiting save goes or ends
    const endAll = async () => {
        for (let i = 0; i < 4 && openSaves < savesSent(); i++) {
            openSaves = savesSent()
            el.dispatchEvent(new CustomEvent('backend-succeeded-event', { detail: { actionId: 'save' } })); await tick(10)
        }
    }
    await endAll()
    log.push('save (the end)')
    el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId: 'save' }, bubbles: true, composed: true }))
    await tick(5)
    for (let i = 0; i < 8 && calls.length; i++) {
        const c = calls.shift()!
        const rec = Number(c.url.match(/\/v\/(\d+)/)?.[1] ?? R)
        log.push(`land ${c.url} → ${JSON.stringify(stored(rec))}`)
        c.answer(200, stored(rec)); await tick(10)
    }
    await endAll()
    document.removeEventListener('server-side-action-requested', onSent)
    try { check() } catch (e) { log.push(`  ✗ ${(e as Error).message}`); return log }
    return []
}

describe('generated sequences: what is saved is what the record on screen holds (A19)', () => {
    const count = Number(process.env.MATEU_SEQUENCES ?? 80)
    const length = Number(process.env.MATEU_SEQUENCE_LENGTH ?? 25)
    const from = Number(process.env.MATEU_SEQUENCE_FROM ?? 1)
    it(`${count} sequences of ${length} steps`, async () => {
        const failures: string[][] = []
        for (let seed = from; seed < from + count; seed++) {
            const failed = await runSequence(seed, length)
            if (failed.length) failures.push(failed)
            document.body.innerHTML = ''
            pendingActions.reset()
            resetPageLoadSlots()
            calls.length = 0
            sent.length = 0
            if (failures.length >= 3) break
        }
        // the seeds are fixed (MATEU_SEQUENCE_FROM, default 1): a red run is the same run every time; its steps are
        // in the failure, and one sequence is replayed with MATEU_SEQUENCES=1 MATEU_SEQUENCE_FROM=<seed>
        if (failures.length) {
            const seedOf = (f: string[]) => f[0].match(/^seed (\d+)/)?.[1]
            throw new Error(`${failures.length} generated sequence(s) saved a wrong value. Replay one with `
                + `MATEU_SEQUENCES=1 MATEU_SEQUENCE_LENGTH=${length} MATEU_SEQUENCE_FROM=${seedOf(failures[0])}\n\n`
                + failures.map((f) => f.join('\n')).join('\n\n'))
        }
    }, 600_000)
})
