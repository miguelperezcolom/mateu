// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import './mateu-component'
import type { MateuComponent } from './mateu-component'
import { setNotifier, ToastMessage } from '@application/Notifier.ts'
import { pendingActions } from './pendingActions'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { componentRenderer } from './renderers/ComponentRenderer.ts'
import { resetPageLoadSlots } from './deferredParts.ts'
import { html } from 'lit'
import { renderComponent } from './renderers/renderComponent.ts'

/**
 * An AutoSave is a save of the form (A20): it waits for the parts still loading like a Save does,
 * whatever its action says about validation — Java's `@AutoSave` adds a bare `*`, not validated.
 * It validates only what its action asks to. A pending part is waited for and the save then sends
 * what the form holds; a failed or refused part refuses it, as it refuses a Save (A9). One AutoSave
 * waits at a time; a change of record while it waits ends it unsent (A18). Without loading parts
 * an AutoSave goes as it always went.
 */

componentRenderer.set({ renderClientSideComponent: (c: any, n: any, b: any, st: any, d: any, a: any, ad: any) => html`<span>${n.metadata?.fieldId ? String(st?.[n.metadata.fieldId]) : ''}</span>${(n.children ?? []).map((k: any) => renderComponent(c, k, b, st, d, a, ad))}` } as any)

type El = MateuComponent & Record<string, any>
/** The element's value-changed handler (typed as a listener, called as the field calls it). */
const changed = (el: El, e: Event) => (el.valueChangedListener as EventListener)(e)

const toasts: ToastMessage[] = []
const sent: CustomEvent[] = []
const recordSent = (e: Event) => sent.push(e as CustomEvent)
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))

const calls: { url: string, answer: (status: number, body: unknown) => void }[] = []
const fetchStub = vi.fn((url: string) => new Promise<Response>((resolve) => {
    calls.push({ url: String(url).replace(/\?n=\d+/, ''), answer: (status, body) => resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })) })
}))
const answer = async (url: string, status: number, body: unknown) => {
    for (let waited = 0; !calls.some((c) => c.url.includes(url)) && waited < 2000; waited += 10) await tick(10)
    const i = calls.findIndex((c) => c.url.includes(url))
    calls.splice(i, 1)[0].answer(status, body)
    await tick(5)
}

let n = 0
const page = (actions: Record<string, unknown>[], withPart = true, extra: Record<string, unknown> = {}) => ({
    id: 'own', type: ComponentType.ServerSide, serverSideType: 'x.Own', route: '/own', actions,
    triggers: [{ type: 'AutoSave', actionId: 'save', debounceMillis: 20 }],
    children: withPart ? [{
        id: 'roomsPart', type: ComponentType.ClientSide, load: { source: { url: `http://svc/rooms?n=${n}` }, resultPath: 'rooms', into: ['rooms'] },
        metadata: { type: 'FormSection', title: 'Rooms' },
        children: [{ type: ComponentType.ClientSide, metadata: { type: 'FormField', fieldId: 'rooms', label: 'Rooms' }, children: [] }],
    }] : [],
    ...extra,
})

const mount = async (component: Record<string, unknown>, state: Record<string, unknown>) => {
    const el = document.createElement('mateu-component') as El
    el.id = 'own'
    el.route = '/form'
    el.consumedRoute = '_empty'
    el.component = component as any
    el.state = state
    el.data = {}
    document.body.appendChild(el)
    await el.updateComplete
    await tick(150) // after paint: the part is asked for
    return el
}

const type = (el: El, value: string) =>
    changed(el, new CustomEvent('value-changed', { detail: { fieldId: 'name', value }, bubbles: true, composed: true }))
const saves = () => sent.filter((e) => e.detail.actionId === 'save').map((e) => e.detail.componentState as Record<string, unknown>)
const toastTexts = () => toasts.map((t: any) => String(t.text ?? t))
const roomsNotices = () => toastTexts().filter((t) => t.includes('Rooms')).length

beforeEach(() => {
    n++
    resetPageLoadSlots()
    toasts.length = 0
    sent.length = 0
    calls.length = 0
    vi.stubGlobal('fetch', fetchStub)
    setNotifier({ show: (m) => toasts.push(m) })
    document.addEventListener('server-side-action-requested', recordSent)
})

afterEach(() => {
    document.removeEventListener('server-side-action-requested', recordSent)
    document.body.innerHTML = ''
    pendingActions.reset()
    setNotifier({ show: () => {} })
    vi.unstubAllGlobals()
})

const ROWS: [string, Record<string, unknown>[]][] = [
    ['only `*` (Java adds it for @AutoSave)', [{ id: '*' }]],
    ['`*` and a validated `save`', [{ id: '*' }, { id: 'save', validationRequired: true }]],
]

describe('an AutoSave waits for the parts still loading (A20)', () => {
    for (const [row, actions] of ROWS) {
        it(`${row}: a pending part is waited for, then the save sends what the form holds`, async () => {
            const el = await mount(page(actions), { id: '42', name: 'Ann' })
            type(el, 'Bob')
            await tick(120)
            expect(saves()).toEqual([])
            await answer('/rooms', 200, { rooms: 7 })
            await tick(80)
            expect(saves()).toHaveLength(1)
            expect(saves()[0]).toMatchObject({ id: '42', name: 'Bob', rooms: 7 })
            expect(toastTexts()).toEqual([])
            void el
        })

        for (const [outcome, status] of [['failed', 500], ['refused', 403]] as const) {
            it(`${row}: a ${outcome} part refuses it, naming the part once however many ticks, and nothing is sent`, async () => {
                const el = await mount(page(actions), { id: '42', name: 'Ann' })
                await answer('/rooms', status, {})
                for (const text of ['Bob', 'Bobby', 'Bobby Lee']) {
                    type(el, text)
                    await tick(120)
                }
                expect(saves()).toEqual([])
                expect(roomsNotices()).toBe(1)
            })
        }
    }

    for (const star of [{ id: '*' }, { id: '*', background: true }])
    it(`text typed while it waits is sent: one save, with the last text${star.background ? ' (a background action, which no double-submit guard holds)' : ''}`, async () => {
        const el = await mount(page([star]), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120) // the AutoSave fired and waits for the part
        type(el, 'Carl')
        await tick(120) // a second tick while the first waits: no second save queued
        expect(saves()).toEqual([])
        await answer('/rooms', 200, { rooms: 7 })
        await tick(80)
        expect(saves()).toHaveLength(1)
        expect(saves()[0]).toMatchObject({ id: '42', name: 'Carl', rooms: 7 })
    })

    it('another record while it waits: nothing is sent', async () => {
        const el = await mount(page([{ id: '*' }]), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        el.component = page([{ id: '*' }]) as any
        el.state = { id: '43', name: 'Zed' }
        await el.updateComplete
        await tick(150)
        for (const c of [...calls]) await answer(c.url, 200, { rooms: 9 })
        await tick(120)
        expect(saves()).toEqual([])
    })

    it('without loading parts an AutoSave goes at once, as before', async () => {
        const el = await mount(page([{ id: '*' }], false), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        expect(saves()).toHaveLength(1)
        expect(saves()[0]).toMatchObject({ id: '42', name: 'Bob' })
    })

    it('a bare `*` is not validated: a form that would fail validation is still auto-saved', async () => {
        const validations = [{ fieldId: 'name', condition: "state['name'] == 'never'", message: 'Never valid' }]
        const el = await mount(page([{ id: '*' }], true, { validations }), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        await answer('/rooms', 200, { rooms: 7 })
        await tick(80)
        expect(saves()).toHaveLength(1)
        expect(toastTexts().some((t) => t.includes('Never valid'))).toBe(false)
    })

    it('a validated `save` still validates its AutoSave once the parts are there', async () => {
        const validations = [{ fieldId: 'name', condition: "state['name'] == 'never'", message: 'Never valid' }]
        const el = await mount(page([{ id: '*' }, { id: 'save', validationRequired: true }], true, { validations }), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        await answer('/rooms', 200, { rooms: 7 })
        await tick(80)
        expect(saves()).toEqual([])
        expect(toastTexts().length).toBeGreaterThan(0)
    })

    describe('a refused AutoSave is not forgotten: it runs again by itself when the part loads (A20)', () => {
        for (const [row, actions] of ROWS)
        it(`${row}: failed, typed, Retry: one save with the last text, and no second notice`, async () => {
            const el = await mount(page(actions), { id: '42', name: 'Ann' })
            await answer('/rooms', 500, {})
            type(el, 'Bob')
            await tick(120)
            type(el, 'Carl')
            await tick(120)
            expect(saves()).toEqual([])
            el.retryDeferredPart('roomsPart')
            await answer('/rooms', 200, { rooms: 7 })
            await tick(80)
            expect(saves()).toHaveLength(1)
            expect(saves()[0]).toMatchObject({ id: '42', name: 'Carl', rooms: 7 })
            expect(roomsNotices()).toBe(1)
        })

        it('taken out of the page and put back (same record): it is kept, and goes when the part loads again', async () => {
            const el = await mount(page([{ id: '*' }]), { id: '42', name: 'Ann' })
            await answer('/rooms', 500, {})
            type(el, 'Bob')
            await tick(120)
            expect(saves()).toEqual([])
            el.remove()
            await tick(20)
            document.body.appendChild(el)
            await el.updateComplete
            await tick(150)
            for (const c of [...calls]) await answer(c.url, 200, { rooms: 7 })
            await tick(120)
            expect(saves()).toHaveLength(1)
            expect(saves()[0]).toMatchObject({ id: '42', name: 'Bob', rooms: 7 })
        })

        it('failed while it waited, then Retry: the same, one save with the last text', async () => {
            const el = await mount(page([{ id: '*' }]), { id: '42', name: 'Ann' })
            type(el, 'Bob')
            await tick(120) // waits for the pending part
            await answer('/rooms', 500, {})
            await tick(20)
            expect(saves()).toEqual([])
            expect(roomsNotices()).toBe(1)
            type(el, 'Carl')
            await tick(120)
            expect(roomsNotices()).toBe(1)
            el.retryDeferredPart('roomsPart')
            await answer('/rooms', 200, { rooms: 7 })
            await tick(80)
            expect(saves()).toHaveLength(1)
            expect(saves()[0]).toMatchObject({ id: '42', name: 'Carl', rooms: 7 })
        })

        it('a Retry that fails again: nothing sent, the notice said again; the next Retry that loads sends it', async () => {
            const el = await mount(page([{ id: '*' }]), { id: '42', name: 'Ann' })
            await answer('/rooms', 500, {})
            type(el, 'Bob')
            await tick(120)
            el.retryDeferredPart('roomsPart')
            await answer('/rooms', 500, {})
            await tick(80)
            expect(saves()).toEqual([])
            expect(roomsNotices()).toBe(2)
            el.retryDeferredPart('roomsPart')
            await answer('/rooms', 200, { rooms: 7 })
            await tick(80)
            expect(saves()).toHaveLength(1)
            expect(saves()[0]).toMatchObject({ id: '42', name: 'Bob', rooms: 7 })
        })

        it('another record before the Retry: nothing is sent because of it, for either record', async () => {
            const el = await mount(page([{ id: '*' }]), { id: '42', name: 'Ann' })
            await answer('/rooms', 500, {})
            type(el, 'Bob')
            await tick(120)
            el.component = page([{ id: '*' }]) as any
            el.state = { id: '43', name: 'Zed' }
            await el.updateComplete
            await tick(150)
            for (const c of [...calls]) await answer(c.url, 200, { rooms: 9 })
            await tick(120)
            expect(saves()).toEqual([])
        })

        it('another record that fails too: its own refusal is said, not taken for the old one', async () => {
            const el = await mount(page([{ id: '*' }]), { id: '42', name: 'Ann' })
            await answer('/rooms', 500, {})
            type(el, 'Bob')
            await tick(120)
            el.component = page([{ id: '*' }]) as any
            el.state = { id: '43', name: 'Zed' }
            await el.updateComplete
            await tick(150)
            for (const c of [...calls]) await answer(c.url, 500, {})
            type(el, 'Zoe')
            await tick(120)
            expect(saves()).toEqual([])
            expect(roomsNotices()).toBe(2)
        })

        it('a Save the user presses is always told why it is refused', async () => {
            const el = await mount(page([{ id: '*' }, { id: 'save', validationRequired: true }]), { id: '42', name: 'Ann' })
            await answer('/rooms', 500, {})
            type(el, 'Bob')
            await tick(120)
            el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId: 'save' }, bubbles: true, composed: true }))
            await tick(20)
            expect(saves()).toEqual([])
            expect(roomsNotices()).toBe(2)
        })
    })

    describe('a part the user may not see (403) says in its place that nothing is being saved (A20)', () => {
        const line = (el: El) => (el.shadowRoot ?? el).querySelector('[data-testid="part-not-saving"]')?.textContent?.trim()

        it('refused: the line names the part, stays while auto-saves are refused, and the toast is said once', async () => {
            const el = await mount(page([{ id: '*' }]), { id: '42', name: 'Ann' })
            await answer('/rooms', 403, {})
            expect(line(el)).toBeUndefined() // nothing refused yet: only "Not available."
            type(el, 'Bob')
            await tick(120)
            await el.updateComplete
            expect(line(el)).toBe("Rooms isn't available to you, so your changes aren't being saved.")
            type(el, 'Bobby')
            await tick(120)
            await el.updateComplete
            expect(line(el)).toBe("Rooms isn't available to you, so your changes aren't being saved.")
            expect(saves()).toEqual([])
            expect(roomsNotices()).toBe(1)
        })

        it('another record: the line goes with the old one', async () => {
            const el = await mount(page([{ id: '*' }]), { id: '42', name: 'Ann' })
            await answer('/rooms', 403, {})
            type(el, 'Bob')
            await tick(120)
            el.component = page([{ id: '*' }]) as any
            el.state = { id: '43', name: 'Zed' }
            await el.updateComplete
            await tick(150)
            for (const c of [...calls]) await answer(c.url, 403, {})
            await el.updateComplete
            expect(line(el)).toBeUndefined()
        })

        it('a failed part (500) keeps its error and Retry, without that line', async () => {
            const el = await mount(page([{ id: '*' }]), { id: '42', name: 'Ann' })
            await answer('/rooms', 500, {})
            type(el, 'Bob')
            await tick(120)
            await el.updateComplete
            expect(line(el)).toBeUndefined()
            expect((el.shadowRoot ?? el).querySelector('[data-testid="part-retry"]')).not.toBeNull()
        })
    })

    describe('two forms that auto-save through an action of their page', () => {
        const form = (id: string, part: string) => ({
            id, type: ComponentType.ServerSide, serverSideType: 'x.' + id, route: '/' + id, actions: [],
            triggers: [{ type: 'AutoSave', actionId: 'save', debounceMillis: 20 }],
            children: [{
                id: part, type: ComponentType.ClientSide, load: { source: { url: `http://svc/${part}?n=${n}` }, resultPath: 'v', into: [part] },
                metadata: { type: 'FormSection', title: part },
                children: [{ type: ComponentType.ClientSide, metadata: { type: 'FormField', fieldId: part, label: part }, children: [] }],
            }],
        })
        const mountIn = async (component: Record<string, unknown>, state: Record<string, unknown>, parent: Node) => {
            const el = document.createElement('mateu-component') as El
            el.id = component.id as string
            el.route = '/form'
            el.consumedRoute = '_empty'
            el.component = component as any
            el.state = state
            el.data = {}
            parent.appendChild(el)
            await el.updateComplete
            return el
        }

        // Neither waits behind the other in the gate (it is keyed by action AND form), and what is sent is the form's
        // own state with its own part. The second form's save then meets the page's double-submit guard while the
        // first is in flight — as it does on a page without load parts (not an A20 matter; reported).
        it('neither is held by the other in the parts gate: each waits for its own part, and sends its own state', async () => {
            const outer = await mountIn({ id: 'outer', type: ComponentType.ServerSide, serverSideType: 'x.Outer', route: '/outer',
                actions: [{ id: '*' }], triggers: [], children: [] }, { id: '42' }, document.body)
            // where the page's own children are drawn: an action they don't declare bubbles to the page there
            const root = outer.shadowRoot!.querySelector('mateu-api-caller')!
            const a = await mountIn(form('formA', 'partA'), { id: 'A1', name: 'Ann' }, root)
            const b = await mountIn(form('formB', 'partB'), { id: 'B1', name: 'Ben' }, root)
            await tick(150)
            changed(a, new CustomEvent('value-changed', { detail: { fieldId: 'name', value: 'Anna' }, bubbles: true, composed: true }))
            changed(b, new CustomEvent('value-changed', { detail: { fieldId: 'name', value: 'Benny' }, bubbles: true, composed: true }))
            await tick(120)
            expect(sent).toHaveLength(0) // both wait, each for its own part
            // B's part first: B goes, carrying B's state only — A's wait did not hold it back
            await answer('/partB', 200, { v: 'b' })
            await tick(60)
            const first = sent.map((e) => (e.detail.parameters as any)?.initiatorState)
            expect(first).toEqual([{ id: 'B1', name: 'Benny', partB: 'b' }])
        })
    })
})
