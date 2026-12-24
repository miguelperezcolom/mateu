// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { html } from 'lit'
import './mateu-component'
import type { MateuComponent } from './mateu-component'
import { setNotifier, ToastMessage } from '@application/Notifier.ts'
import { pendingActions } from './pendingActions'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { componentRenderer } from './renderers/ComponentRenderer.ts'
import { renderComponent } from './renderers/renderComponent.ts'
import { resetPageLoadSlots } from './deferredParts.ts'
import { carrying, sentStates } from './echo.ts'

/**
 * A part's loaded value belongs to the view and the record it was loaded for (A18). A server
 * redraw (in place too), another component or another record starts the parts again: a late
 * answer of the old binding is dropped, a save waiting for parts is cancelled if its binding is
 * gone. A parent re-binding the same state, a state-only answer, a record that gets its id when it
 * is saved, or the element moved in the page keep the binding and what was loaded.
 * Real elements in the document (the reviewer's attack cases); the transport is
 * `server-side-action-requested`, the services a scripted `fetch`.
 */

const toasts: ToastMessage[] = []
const sent: CustomEvent[] = []
const recordSent = (e: Event) => sent.push(e as CustomEvent)
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))

const calls: { url: string, answer: (status: number, body: unknown) => void }[] = []
const fetchStub = vi.fn((url: string) => new Promise<Response>((resolve) => {
    calls.push({ url: String(url).replace(/\?n=\d+/, ''), answer: (status, body) => resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })) })
}))
const answer = async (url: string, status: number, body: unknown) => {
    const i = calls.findIndex((c) => c.url.includes(url))
    expect(i, `a call to ${url}`).toBeGreaterThanOrEqual(0)
    calls.splice(i, 1)[0].answer(status, body)
    await tick(5)
}

componentRenderer.set({ renderClientSideComponent: (c: any, n: any, b: any, st: any, d: any, a: any, ad: any) => html`<span>${n.metadata?.fieldId ? String(st?.[n.metadata.fieldId]) : ''}</span>${(n.children ?? []).map((k: any) => renderComponent(c, k, b, st, d, a, ad))}` } as any)

type El = MateuComponent & Record<string, any>

const mount = async (component: Record<string, unknown>, state: Record<string, unknown>, parent: Node) => {
    const el = document.createElement('mateu-component') as El
    el.id = (component.id as string) ?? 'cmp'
    el.route = '/form'
    el.consumedRoute = '_empty'
    el.component = component as any
    el.state = state
    el.data = {}
    parent.appendChild(el)
    await el.updateComplete
    return el
}

let n = 0
const field = (id: string) => ({ type: ComponentType.ClientSide, metadata: { type: 'FormField', fieldId: id, label: id }, children: [] })
const page = (id: string, load: Record<string, unknown> = {}, over: Record<string, unknown> = {}): Record<string, any> => ({
    id, type: ComponentType.ServerSide, serverSideType: 'x.Guest', route: '/guest', triggers: [],
    actions: [{ id: 'save', validationRequired: true }, { id: 'refresh' }],
    children: [{ id: 'notesPart', type: ComponentType.ClientSide,
        load: { source: { url: `http://svc/notes?n=${n}` }, resultPath: 'notes', into: ['notes'], ...load },
        metadata: { type: 'FormSection', title: 'Notes' }, children: [field('notes')] }, field('name')],
    ...over,
})
const BY_ID = () => ({ source: { url: `http://svc/notes/\${state.id}?n=${n}` } })
const frag = (el: El, component: any, state: any) => el.applyFragment({ targetComponentId: el.id, component, state, action: 'Replace' } as any)
const save = (el: El) => el.manageActionRequestedEvent(new CustomEvent('action-requested', {
    detail: { actionId: 'save' }, bubbles: true, composed: true,
}))
const edit = (el: El, fieldId: string, value: unknown) =>
    (el.valueChangedListener as EventListener)(new CustomEvent('value-changed', { detail: { fieldId, value } }))
const saved = () => sent.filter(e => e.detail.actionId === 'save').map(e => e.detail.componentState)

// (each test waits on animation frames and timers: on a heavily loaded machine 5 s is not enough)
vi.setConfig({ testTimeout: 20_000 })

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

describe('another record or another view: the parts start again (A18)', () => {
    it('an in-place redraw with record 2 asks for its part again and the save waits for it', async () => {
        const el = await mount(page('g'), { id: '1', name: 'A' }, document.body)
        await tick(150); await answer('/notes', 200, { notes: 'notes of 1' })
        frag(el, page('g2'), { id: '2', name: 'B' }); await tick(150)
        expect(el.deferredPartView('notesPart')?.status).toBe('pending')
        save(el); await tick(5)
        expect(saved()).toEqual([])
        await answer('/notes', 200, { notes: 'notes of 2' }); await tick(10)
        expect(saved()).toEqual([expect.objectContaining({ id: '2', notes: 'notes of 2' })])
    })

    it('record 1\'s late answer is dropped once record 2 is drawn (fragment)', async () => {
        const el = await mount(page('g', BY_ID()), { id: '1', name: 'A' }, document.body)
        await tick(150)
        frag(el, page('g2', BY_ID()), { id: '2', name: 'B' }); await tick(150)
        await answer('/notes/1', 200, { notes: 'notes of 1' })
        expect(el.state.notes).toBeUndefined()
        save(el); await tick(5)
        expect(saved()).toEqual([])
        await answer('/notes/2', 200, { notes: 'notes of 2' }); await tick(10)
        expect(saved()[0]?.notes).toBe('notes of 2')
    })

    it('the parent binding record 2 (another component and state) asks again; record 1\'s answer is dropped', async () => {
        const el = await mount(page('g', BY_ID()), { id: '1', name: 'A' }, document.body)
        await tick(150)
        el.component = page('g2', BY_ID()) as any; el.state = { id: '2', name: 'B' }; await el.updateComplete; await tick(150)
        await answer('/notes/1', 200, { notes: 'notes of 1' })
        expect(el.state.notes).toBeUndefined()
        expect(calls.map(c => c.url)).toEqual(['http://svc/notes/2'])
        save(el); await tick(5)
        expect(saved()).toEqual([])
    })

    it('another view arriving by fragment loads its own parts and gates the save; the old answer is dropped', async () => {
        const el = await mount(page('g'), { id: '1', name: 'A' }, document.body)
        await tick(150)
        const other = page('o', { source: { url: `http://svc/other?n=${n}` }, into: ['other'], resultPath: 'other' }, { serverSideType: 'x.Other' })
        other.children[0].id = 'otherPart'; other.children[0].children = [field('other')]
        frag(el, other, { id: '9' }); await tick(150)
        expect(el.deferredPartView('otherPart')?.status).toBe('pending')
        await answer('/notes', 200, { notes: 'notes of 1' })
        expect(el.state.notes).toBeUndefined()
        save(el); await tick(5)
        expect(saved()).toEqual([])
    })

    it('a state-only answer with another record starts the parts again', async () => {
        const el = await mount(page('g', BY_ID()), { id: '1', name: 'A' }, document.body)
        await tick(150); await answer('/notes/1', 200, { notes: 'notes of 1' })
        el.applyFragment({ targetComponentId: el.id, state: { id: '2', name: 'B' } } as any); await tick(400)
        expect(calls.map(c => c.url)).toEqual(['http://svc/notes/2'])
        save(el); await tick(5)
        expect(saved()).toEqual([])
    })
})

describe('a save waiting for parts belongs to its view and record', () => {
    it('the view replaced with record 2 while it waits: nothing is saved', async () => {
        const el = await mount(page('g'), { id: '1', name: 'A' }, document.body)
        await tick(150); save(el); await tick(5)
        frag(el, page('g2'), { id: '2', name: 'B' }); await tick(20)
        await answer('/notes', 200, { notes: 'notes of 1' }); await tick(10)
        expect(saved()).toEqual([])
    })

    it('the element removed while it waits: nothing is saved', async () => {
        const el = await mount(page('g'), { id: '1', name: 'A' }, document.body)
        await tick(150); save(el); await tick(5)
        el.remove(); await tick(20)
        expect(saved()).toEqual([])
    })

    it('a reload that is due when Save is pressed (the user changed what the part reads) is waited for', async () => {
        const el = await mount(page('g', { source: { url: `http://svc/addr/\${state.customer}?n=${n}` }, resultPath: 'notes' }), { id: '1', customer: 'A' }, document.body)
        await tick(150); await answer('/addr/A', 200, { notes: 'address of A' })
        edit(el, 'customer', 'B'); await tick(50)
        save(el); await tick(5)
        expect(saved()).toEqual([])
        await answer('/addr/B', 200, { notes: 'address of B' }); await tick(10)
        expect(saved()).toEqual([expect.objectContaining({ customer: 'B', notes: 'address of B' })])
    })
})

describe('the same view and record keep what was loaded', () => {
    it('the parent binding the same state again keeps the loaded value', async () => {
        const el = await mount(page('g'), { id: '1', name: 'A' }, document.body)
        await tick(150); await answer('/notes', 200, { notes: 'notes of 1' }); await tick(20)
        el.state = { id: '1', name: 'A' }; await tick(50)
        expect(el.state.notes).toBe('notes of 1')
        save(el); await tick(5)
        expect(saved()[0]?.notes).toBe('notes of 1')
    })

    it('a loaded field the user then edited keeps the edit over a parent re-bind and a state-only answer', async () => {
        const el = await mount(page('g'), { id: '1', name: 'A' }, document.body)
        await tick(150); await answer('/notes', 200, { notes: 'notes of 1' }); await tick(20)
        edit(el, 'notes', 'typed'); await tick(20)
        el.state = { id: '1', name: 'A' }; await tick(50)
        expect(el.state.notes).toBe('typed')
        el.applyFragment({ targetComponentId: el.id, state: { total: 3 } } as any); await tick(50)
        expect(el.state.notes).toBe('typed')
        expect(calls).toHaveLength(0)
        save(el); await tick(5)
        expect(saved()[0]?.notes).toBe('typed')
    })

    it('a value that really is empty: a part that loaded null stays loaded, and the save goes', async () => {
        const el = await mount(page('g'), { id: '1', name: 'A' }, document.body)
        await tick(150); await answer('/notes', 200, { notes: null }); await tick(20)
        expect(el.deferredPartView('notesPart')?.status).toBe('loaded')
        el.applyFragment({ targetComponentId: el.id, state: { name: 'A2' } } as any); await tick(400)
        expect(calls).toHaveLength(0)
        save(el); await tick(5)
        expect(saved()).toEqual([expect.objectContaining({ name: 'A2', notes: null })])
    })

    it('an action on the same record (sameRecord) that empties a loaded field, state only: the null is shown and saved', async () => {
        const el = await mount(page('g'), { id: '1', name: 'A' }, document.body)
        await tick(150); await answer('/notes', 200, { notes: 'notes of 1' }); await tick(20)
        const sentThen = sentStates(el, el.state, {})
        el.applyFragment(carrying({ targetComponentId: el.id, state: { id: '1', name: 'A', notes: null }, sameRecord: true } as any, sentThen)); await tick(50)
        expect(el.state.notes).toBeNull()
        // the parent re-binding its older copy does not bring the old value back
        el.state = { id: '1', name: 'A', notes: 'notes of 1' }; await tick(50)
        expect(el.state.notes).toBeNull()
        expect(el.deferredPartView('notesPart')?.status).toBe('loaded')
        expect(calls).toHaveLength(0)
        save(el); await tick(5)
        expect(saved()).toEqual([expect.objectContaining({ notes: null })])
    })

    it('the record not known to be the same (no sameRecord): an emptied loaded value is asked again, never taken as cleared', async () => {
        const el = await mount(page('g'), { name: 'A' }, document.body)
        await tick(150); await answer('/notes', 200, { notes: 'notes of 1' }); await tick(20)
        const sentThen = sentStates(el, el.state, {})
        el.applyFragment(carrying({ targetComponentId: el.id, state: { name: 'A', notes: null } } as any, sentThen)); await tick(50)
        expect(el.deferredPartView('notesPart')?.status).toBe('pending')
        save(el); await tick(5)
        expect(saved()).toEqual([])
        await answer('/notes', 200, { notes: 'notes of 1' }); await tick(10)
        expect(saved()).toEqual([expect.objectContaining({ notes: 'notes of 1' })])
    })

    it('a redraw of the same record (sameRecord) keeps a loaded part and a cleared key; without the key it asks again', async () => {
        const el = await mount(page('g'), { id: '1', name: 'A' }, document.body)
        await tick(150); await answer('/notes', 200, { notes: 'notes of 1' }); await tick(20)
        el.applyFragment(carrying({ targetComponentId: el.id, component: page('g2'), state: { id: '1', name: 'A', notes: 'notes of 1' }, action: 'Replace', sameRecord: true } as any, sentStates(el, el.state, {}))); await tick(400)
        expect(el.deferredPartView('notesPart')?.status).toBe('loaded')
        expect(calls).toHaveLength(0)
        el.applyFragment(carrying({ targetComponentId: el.id, component: page('g3'), state: { id: '1', name: 'A', notes: null }, action: 'Replace', sameRecord: true } as any, sentStates(el, el.state, {}))); await tick(400)
        expect(el.deferredPartView('notesPart')?.status).toBe('loaded')
        expect(el.state.notes).toBeNull()
        expect(calls).toHaveLength(0)
        // no key: a redraw may be another record, the part is asked again
        el.applyFragment(carrying({ targetComponentId: el.id, component: page('g4'), state: { id: '1', name: 'A', notes: null }, action: 'Replace' } as any, sentStates(el, el.state, {}))); await tick(400)
        expect(calls).toHaveLength(1)
    })

    it('a new record that gets its id when it is saved keeps its binding and what was typed', async () => {
        const el = await mount(page('g'), { name: '' }, document.body)
        await tick(150); await answer('/notes', 200, { notes: 'default notes' }); await tick(20)
        edit(el, 'name', 'New guest'); await tick(20)
        edit(el, 'notes', 'typed notes'); await tick(20)
        save(el); await tick(5)
        expect(saved()).toEqual([expect.objectContaining({ name: 'New guest', notes: 'typed notes' })])
        el.applyFragment({ targetComponentId: el.id, state: { id: '77' } } as any); await tick(400)
        expect(el.state).toMatchObject({ id: '77', name: 'New guest', notes: 'typed notes' })
        expect(el.deferredPartView('notesPart')?.status).toBe('loaded')
        expect(calls).toHaveLength(0)
    })

    it('moved in the page (detached and attached again): still gates a save, and what was loaded stays loaded', async () => {
        const el = await mount(page('g'), { id: '1', name: 'A' }, document.body)
        await tick(150)
        const box = document.createElement('div'); document.body.appendChild(box); box.appendChild(el)
        await tick(150)
        save(el); await tick(5)
        expect(saved()).toEqual([])
        expect(el.deferredPartView('notesPart')?.status).toBe('pending')
        // the new controller asks the same request: the one call in flight serves it
        expect(calls.map(c => c.url)).toEqual(['http://svc/notes'])
        await answer('/notes', 200, { notes: 'notes of 1' }); await tick(10)
        expect(saved()[0]?.notes).toBe('notes of 1')
        expect(saved()).toHaveLength(1)
        const box2 = document.createElement('div'); document.body.appendChild(box2); box2.appendChild(el)
        await tick(150)
        expect(el.deferredPartView('notesPart')?.status).toBe('loaded')
        expect(calls).toHaveLength(0)
    })

    it('typed before an on:shown part is asked for, and a dialog\'s bound value, both win over the answer', async () => {
        vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
        const el = await mount(page('g', { on: 'shown' }), { id: '1' }, document.body); await tick(100)
        edit(el, 'notes', 'typed'); await tick(20)
        el.shownDeferredPart('notesPart'); await tick(20); await answer('/notes', 200, { notes: 'stored' })
        expect(el.state.notes).toBe('typed')
        const el2 = await mount(page('g2'), { id: '2' }, document.body); await tick(150)
        el2.applyBoundValues({ notes: 'from the dialog' }); await tick(20); await answer('/notes', 200, { notes: 'stored' })
        expect(el2.state.notes).toBe('from the dialog')
    })
})

describe('a save declared on the outer component, pressed in an inner form (should-fix 7)', () => {
    const hostPage = { id: 'host', type: ComponentType.ServerSide, serverSideType: 'x.Crud', route: '/crud', triggers: [], children: [],
        actions: [{ id: 'save', validationRequired: true }] }
    const bubbled = async (hostC: Record<string, unknown>, innerC: Record<string, unknown>) => {
        const host = await mount(hostC, { filter: 'x' }, document.body)
        const slot = document.createElement('div'); (host.shadowRoot ?? host.attachShadow({ mode: 'open' })).appendChild(slot)
        slot.addEventListener('action-requested', host.actionRequestedListener)
        const inner = await mount(innerC, { id: '1', name: 'A' }, slot)
        await tick(150)
        return { host, inner }
    }

    it('waits for the inner form\'s parts', async () => {
        const { inner } = await bubbled(hostPage, page('g', {}, { actions: [] }))
        save(inner); await tick(5)
        expect(saved()).toEqual([])
        await answer('/notes', 200, { notes: 'loaded' }); await tick(10)
        expect(saved()).toHaveLength(1)
        expect(saved()[0]).toMatchObject({ id: '1', notes: 'loaded' })
    })

    it('sends what the inner form holds when it goes, not the copy from the press', async () => {
        const { inner } = await bubbled(page('h', {}, { serverSideType: 'x.Crud' }), { ...page('g', {}, { actions: [] }), children: [field('name')] })
        save(inner); await tick(5)
        expect(saved()).toEqual([])
        inner.state = { ...inner.state, name: 'typed while waiting' }; await tick(5)
        await answer('/notes', 200, { notes: 'n' }); await tick(10)
        const sentSave = sent.filter(e => e.detail.actionId === 'save')
        expect(sentSave).toHaveLength(1)
        expect(sentSave[0].detail.parameters?.initiatorState?.name ?? sentSave[0].detail.componentState?.name).toBe('typed while waiting')
    })
})


describe('what an answer says about a loaded key, read against its request (A19; the reviewer\'s T30–T38)', () => {
    const start = async (state: Record<string, unknown> = { id: '1', name: 'A', notes: null }, load: Record<string, unknown> = {}) => {
        const el = await mount(page('g', load), state, document.body); await tick(150); return el
    }
    const press = (el: El) => sentStates(el, el.state, {})
    const reply = async (el: El, sentThen: ReturnType<typeof sentStates>, state: any, extra: Record<string, unknown> = {}) => {
        el.applyFragment(carrying({ targetComponentId: el.id, state, action: 'Replace', ...extra } as any, sentThen)); await tick(150)
    }

    it('T31: an action sent while the part loads, answered with state only after the load landed: the loaded value stays', async () => {
        const el = await start()
        const sentThen = press(el)
        await answer('/notes', 200, { notes: 'stored' })
        await reply(el, sentThen, { id: '1', name: 'A', notes: null }, { sameRecord: true })
        expect(el.state.notes).toBe('stored')
        save(el); await tick(20)
        expect(saved().every((b) => b.notes === 'stored')).toBe(true)
    })

    it.each([[true], [false]])('T33: a button empties the loaded notes and redraws (sameRecord: %s)', async (known) => {
        const el = await start(); await answer('/notes', 200, { notes: 'old' })
        await reply(el, press(el), { id: '1', name: 'A', notes: null }, { component: page('g2'), ...(known ? { sameRecord: true } : {}) })
        if (known) {
            expect(calls).toHaveLength(0)
            save(el); await tick(20)
            expect(saved()[0]?.notes).toBeNull()
        } else {
            // not known to be the same record: asked again, the stored value comes back (visible), never a blank
            expect(calls).toHaveLength(1)
            save(el); await tick(20)
            expect(saved()).toEqual([])
            await answer('/notes', 200, { notes: 'old' }); await tick(20)
            expect(saved()[0]?.notes).toBe('old')
        }
    })

    it('T34 (known limit): no identity, a state answer that moves to another record and leaves the key out keeps the old value', async () => {
        const el = await start({ code: 'A1', notes: null }); await answer('/notes', 200, { notes: 'of A1' })
        await reply(el, press(el), { code: 'B2' })
        save(el); await tick(20)
        // A19 says so: such a button must redraw with a new object, name itself in `reloadAfter`, or the page needs an id
        expect(saved()[0]).toMatchObject({ code: 'B2', notes: 'of A1' })
    })

    it('T34 with sameRecord: false the same move asks again', async () => {
        const el = await start({ code: 'A1', notes: null }); await answer('/notes', 200, { notes: 'of A1' })
        await reply(el, press(el), { code: 'B2' }, { sameRecord: false })
        save(el); await tick(20)
        expect(saved()).toEqual([])
        await answer('/notes', 200, { notes: 'of B2' }); await tick(20)
        expect(saved()[0]).toMatchObject({ code: 'B2', notes: 'of B2' })
    })

    it('T35: a redraw brings another record without id and leaves the key out: asked again, nothing carried over', async () => {
        const el = await start({ code: 'A1' }); await answer('/notes', 200, { notes: 'of A1' })
        await reply(el, press(el), { code: 'B2' }, { component: page('g2') })
        save(el); await tick(20)
        expect(saved().some((b) => b.code === 'B2' && b.notes === 'of A1')).toBe(false)
    })

    it.each([['echoed', { name: 'B', notes: 'notes of 1' }], ['left out', { name: 'B' }], ['emptied', { name: 'B', notes: null }]])(
        'T36: no identity, void next(), notes %s: never a blank, and an emptied one is asked again', async (how, ans) => {
            const el = await start({ name: 'A', notes: null }); await answer('/notes', 200, { notes: 'notes of 1' })
            await reply(el, press(el), ans)
            save(el); await tick(20)
            if (how === 'emptied') {
                expect(saved()).toEqual([])
                expect(calls).toHaveLength(1)
            } else {
                // echoed or left out: A19's known limit (T34) — what A loaded goes with B
                expect(saved().every((b) => b.notes === 'notes of 1')).toBe(true)
            }
        })

    it('T37: the move changes what the source reads: the reload is due and the save waits for it', async () => {
        const el = await start({ name: 'A', notes: null }, { source: { url: `http://svc/notes/\${state.name}?n=${n}` } })
        await answer('/notes/A', 200, { notes: 'notes of 1' })
        await reply(el, press(el), { name: 'B', notes: 'notes of 1' })
        save(el); await tick(20)
        expect(saved()).toEqual([])
    })

    it('T38: the button named in reloadAfter asks for the part again', async () => {
        const el = await start({ name: 'A', notes: null }, { reloadAfter: ['next'] })
        await answer('/notes', 200, { notes: 'notes of 1' })
        await reply(el, press(el), { name: 'B', notes: 'notes of 1' })
        el.handleBackendSucceeded(new CustomEvent('backend-call-succeeded', { detail: { actionId: 'next' } })); await tick(20)
        save(el); await tick(20)
        expect(saved()).toEqual([])
        await answer('/notes', 200, { notes: 'notes of 2' }); await tick(30)
        expect(saved()[0]).toMatchObject({ name: 'B', notes: 'notes of 2' })
    })

    it('T19: a required field in a part never shown is loaded for the save, not reported empty', async () => {
        vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
        const el = await mount(page('g', { on: 'shown' }, { validations: [{ fieldId: 'notes', condition: 'state.notes', message: 'required' }] }), { id: '1' }, document.body); await tick(100)
        save(el); await tick(20)
        expect(calls).toHaveLength(1)
        expect(toasts).toEqual([])
    })
})

describe('the four faults the generated sequences found (A19), step by step', () => {
    let url = ''
    // the view as the server draws it (again): the part reads the record's code, or nothing
    const view = (id: string) => page(id, { source: { url } })
    const at = async (state: Record<string, unknown>, from = `http://svc/notes/\${state.code}?n=${n}`) => {
        url = from
        const el = await mount(view('g'), state, document.body); await tick(150); return el
    }
    const press = (el: El) => sentStates(el, el.state, {})
    const reply = async (el: El, sentThen: ReturnType<typeof sentStates>, state: any, extra: Record<string, unknown> = {}) => {
        el.applyFragment(carrying({ targetComponentId: el.id, state, action: 'Replace', ...extra } as any, sentThen)); await tick(150)
    }

    it('1. a state answer to a request from an older drawing does not put that record back (seed 29)', async () => {
        // record 1 loaded; "touch" pressed on record 1; "next → 3" redraws record 3; then the touch answers
        const el = await at({ code: '1', notes: null }); await answer('/notes/1', 200, { notes: 'stored 1' })
        const touch = press(el)
        await reply(el, press(el), { code: '3', notes: null }, { component: view('g2'), sameRecord: false })
        await answer('/notes/3', 200, { notes: 'stored 3' })
        await reply(el, touch, { code: '1', notes: 'stored 1' }, { sameRecord: true })
        expect(el.state).toMatchObject({ code: '3', notes: 'stored 3' })
        save(el); await tick(20)
        expect(saved()).toEqual([expect.objectContaining({ code: '3', notes: 'stored 3' })])
    })

    it('2. a late redraw does not bring the record on screen\'s loaded value into its own record (seed 1134)', async () => {
        // record 3 on screen; "clear" pressed on record 3 before it loaded; "other → 1" redraws record 1, which loads;
        // then the clear answers, redrawing record 3: record 1's value must not be restored into it
        const el = await at({ code: '3', notes: null })
        const clear = press(el)
        await reply(el, press(el), { code: '1', notes: null }, { component: view('g2'), sameRecord: false })
        await answer('/notes/1', 200, { notes: 'stored 1' })
        await reply(el, clear, { code: '3', notes: null }, { component: view('g3'), sameRecord: true })
        expect(el.state.notes).not.toBe('stored 1')
        save(el); await tick(20)
        expect(saved()).toEqual([])
        const late = calls.filter((c) => c.url.includes('/notes/3'))
        late.forEach((c) => { calls.splice(calls.indexOf(c), 1); c.answer(200, { notes: 'stored 3' }) }); await tick(30)
        expect(saved().every((b) => b.code === '3' && b.notes !== 'stored 1')).toBe(true)
    })

    it('3. on a page without identity, an edit typed during the wait does not follow a move to another record (seed 138)', async () => {
        // "next → 2" (return this) pressed before the part landed; it lands and the user types while the press waits;
        // the redraw is record 2 (not known as the same) and says back the null that was sent
        const el = await at({ name: 'name 3', notes: null }, `http://svc/notes?n=${n}`)
        const next = press(el)
        await answer('/notes', 200, { notes: 'stored' })
        edit(el, 'notes', 'typed b'); await tick(10)
        await reply(el, next, { name: 'name 2', notes: null }, { component: view('g2') })
        await answer('/notes', 200, { notes: 'stored' }); await tick(20)
        save(el); await tick(20)
        expect(saved()).toEqual([expect.objectContaining({ name: 'name 2', notes: 'stored' })])
    })

    it('4. another object\'s field initializer is not held over the reload (seed 5137)', async () => {
        // "other → 2" on a server without sameRecord, ids not called `id`: the new object's notes are its initializer
        const el = await at({ code: '1', notes: null }); await answer('/notes/1', 200, { notes: 'stored 1' })
        await reply(el, press(el), { code: '2', notes: 'initial' }, { component: view('g2') })
        save(el); await tick(20)
        expect(saved()).toEqual([])
        await answer('/notes/2', 200, { notes: 'stored 2' }); await tick(20)
        expect(saved()).toEqual([expect.objectContaining({ code: '2', notes: 'stored 2' })])
    })
})

describe('a late answer after a redraw of the same record (the reviewer\'s T42–T45)', () => {
    const start = async (state: Record<string, unknown> = { id: '1', name: 'A', notes: null }) => {
        const el = await mount(page('g'), state, document.body); await tick(150); return el
    }
    const press = (el: El) => sentStates(el, el.state, {})
    const reply = async (el: El, sentThen: ReturnType<typeof sentStates>, state: any, extra: Record<string, unknown> = {}) => {
        el.applyFragment(carrying({ targetComponentId: el.id, state, action: 'Replace', ...extra } as any, sentThen)); await tick(150)
    }
    const landIfAsked = async () => { if (calls.length) await answer('/notes', 200, { notes: 'old' }) }

    it.each([[{ sameRecord: true }], [{}]])('T42: a slow action answers with state only after a redraw of the same id (%o): its result is kept', async (key) => {
        // record 1 loaded; a slow action is pressed; another action redraws record 1 and answers first; the slow one answers
        const el = await start(); await answer('/notes', 200, { notes: 'old' })
        const slow = press(el)
        await reply(el, press(el), { id: '1', name: 'A', notes: 'old' }, { component: page('g'), ...key })
        await landIfAsked()
        await reply(el, slow, { id: '1', name: 'CALCULATED', notes: 'old' }, key)
        save(el); await tick(20)
        expect(saved()[0]).toMatchObject({ id: '1', name: 'CALCULATED', notes: 'old' })
    })

    it('T44: a late redraw of the same record keeps what the user typed meanwhile in the loaded field', async () => {
        const el = await start(); await answer('/notes', 200, { notes: 'old' })
        const slow = press(el)
        await reply(el, press(el), { id: '1', name: 'A', notes: 'old' }, { component: page('g'), sameRecord: true })
        edit(el, 'notes', 'typed'); await tick(20)
        await reply(el, slow, { id: '1', name: 'A', notes: 'old' }, { component: page('g'), sameRecord: true })
        await landIfAsked()
        save(el); await tick(20)
        expect(saved()[0]).toMatchObject({ id: '1', notes: 'typed' })
    })

    it('T45: after a redraw of another record, the old record\'s late answer never comes back', async () => {
        const el = await start(); await answer('/notes', 200, { notes: 'old' })
        const slow = press(el)
        await reply(el, press(el), { id: '2', name: 'B' }, { component: page('g'), sameRecord: false })
        await answer('/notes', 200, { notes: 'two' })
        await reply(el, slow, { id: '1', name: 'CALCULATED', notes: 'old' }, { sameRecord: true })
        save(el); await tick(20)
        expect(saved()[0]).toMatchObject({ id: '2', name: 'B', notes: 'two' })
    })

    it('T43 (known limit): no identity, a redraw in between, then a first save answers with its id: dropped', async () => {
        const el = await start({ name: 'A', notes: null }); await answer('/notes', 200, { notes: 'x' })
        const firstSave = press(el)
        await reply(el, press(el), { name: 'A', notes: 'x' }, { component: page('g') })
        await landIfAsked()
        await reply(el, firstSave, { id: '7', name: 'A', notes: 'x' })
        // nothing tells this record from another one drawn in between (the server sends no `sameRecord` without
        // identity): the way out is an identity the record has before its first save (A19)
        expect(el.state.id).toBeUndefined()
    })
})

describe('a record without identity: an action waits for the one in flight (T43, the duplicate on a second Save)', () => {
    const press = (el: El, actionId: string) => el.manageActionRequestedEvent(new CustomEvent('action-requested', {
        detail: { actionId }, bubbles: true, composed: true,
    }))
    const ended = async (el: El, actionId: string, kind = 'backend-succeeded-event') => {
        el.dispatchEvent(new CustomEvent(kind, { detail: { actionId } })); await tick(20)
    }
    // (what a request was sent with is noted when it is SENT — with the record number of that moment)
    const noted = new WeakMap<CustomEvent, ReturnType<typeof sentStates>>()
    const sentNow = (el: El, id: string) => { const e = sent.filter((x) => x.detail.actionId === id).at(-1)!; noted.set(e, sentStates(el, e.detail.componentState, {})) }
    const answerTo = async (el: El, e: CustomEvent, state: any, extra: Record<string, unknown> = {}) => {
        el.applyFragment(carrying({ targetComponentId: el.id, state, action: 'Replace', ...extra } as any, noted.get(e)!)); await tick(150)
    }
    const of = (id: string) => sent.filter((e) => e.detail.actionId === id)

    it('a first save, a button that redraws pressed while it runs, a second save: one record, then an update', async () => {
        const el = await mount(page('g'), { id: null, name: 'A', notes: null }, document.body); await tick(150)
        await answer('/notes', 200, { notes: 'x' })
        save(el); await tick(20); sentNow(el, 'save')
        expect(of('save')).toHaveLength(1)
        // pressed while the first save runs: not sent yet
        press(el, 'refresh'); await tick(20)
        expect(of('refresh')).toHaveLength(0)
        // the first save assigns the id; once it ended, the button goes, from the record with its id
        await answerTo(el, of('save')[0], { id: '7', name: 'A', notes: 'x' })
        await ended(el, 'save')
        expect(of('refresh')).toHaveLength(1)
        expect(of('refresh')[0].detail.componentState).toMatchObject({ id: '7' })
        sentNow(el, 'refresh')
        await answerTo(el, of('refresh')[0], { id: '7', name: 'A', notes: 'x' }, { component: page('g') })
        await ended(el, 'refresh')
        if (calls.length) await answer('/notes', 200, { notes: 'x' })
        save(el); await tick(20)
        expect(of('save').map((e) => e.detail.componentState.id)).toEqual([null, '7'])
    })

    it('a page with an id never waits', async () => {
        const withId = await mount(page('g'), { id: '1', name: 'A', notes: null }, document.body); await tick(150)
        await answer('/notes', 200, { notes: 'x' })
        save(withId); press(withId, 'refresh'); await tick(20)
        expect(of('save')).toHaveLength(1)
        expect(of('refresh')).toHaveLength(1)
    })

    it('what waits goes with the view: detached, nothing is sent later', async () => {
        const el = await mount(page('g'), { name: 'A', notes: null }, document.body); await tick(150)
        await answer('/notes', 200, { notes: 'x' })
        save(el); press(el, 'refresh'); await tick(20)
        el.remove(); await tick(20)
        await ended(el, 'save')
        expect(of('refresh')).toHaveLength(0)
    })
})

describe('what an answer drew, and the record on screen when a late one comes (the reviewer\'s T46–T47)', () => {
    const start = async () => { const el = await mount(page('g'), { id: '1', name: 'A', notes: null }, document.body); await tick(150); return el }
    const press = (el: El) => sentStates(el, el.state, {})
    const reply = async (el: El, sentThen: ReturnType<typeof sentStates>, state: any, extra: Record<string, unknown> = {}) => {
        el.applyFragment(carrying({ targetComponentId: el.id, state, action: 'Replace', ...extra } as any, sentThen)); await tick(150)
    }
    const parentBinds = (el: El, id: string, state: any) => { el.component = page(id) as any; el.state = state }

    it.each([['g'], ['h']])('T46: an answer redraws record 1 and the parent binds record 2 (component %s) in the same tick: record 2 is asked for', async (other) => {
        const el = await start(); await answer('/notes', 200, { notes: 'old' })
        el.applyFragment(carrying({ targetComponentId: el.id, state: { id: '1', name: 'A', notes: 'old' }, component: page('g'), sameRecord: true, action: 'Replace' } as any, press(el)))
        parentBinds(el, other, { id: '2', name: 'B', notes: null }); await tick(150)
        expect(calls).toHaveLength(1)
        await answer('/notes', 200, { notes: 'two' })
        save(el); await tick(20)
        expect(saved()[0]).toMatchObject({ id: '2', notes: 'two' })
    })

    it.each([['g'], ['h']])('T46b: …and a late state answer of record 1 (component %s) is dropped', async (other) => {
        const el = await start(); await answer('/notes', 200, { notes: 'old' })
        const slow = press(el)
        el.applyFragment(carrying({ targetComponentId: el.id, state: { id: '1', name: 'A', notes: 'old' }, component: page('g'), sameRecord: true, action: 'Replace' } as any, press(el)))
        parentBinds(el, other, { id: '2', name: 'B', notes: null }); await tick(150)
        if (calls.length) await answer('/notes', 200, { notes: 'two' })
        await reply(el, slow, { id: '1', name: 'A LATE', notes: 'old' }, { sameRecord: true })
        expect(el.state).toMatchObject({ id: '2', name: 'B' })
    })

    it('T47: record 2 drawn without parts, a late redraw of 1 (sameRecord true), then a late state answer of 2: record 1 stays', async () => {
        const el = await start(); await answer('/notes', 200, { notes: 'one' })
        const slow1 = press(el)
        await reply(el, press(el), { id: '2', name: 'B' }, { component: page('b', {}, { children: [field('name')] }), sameRecord: false })
        const slow2 = press(el)
        // the key is about the request's own record (1), not about record 2 on screen
        await reply(el, slow1, { id: '1', name: 'A' }, { component: page('g'), sameRecord: true })
        if (calls.length) await answer('/notes', 200, { notes: 'one' })
        await reply(el, slow2, { id: '2', name: 'B2' }, { sameRecord: true })
        save(el); await tick(20)
        expect(saved()[0]).toMatchObject({ id: '1', name: 'A', notes: 'one' })
    })
})

describe('the press that waits for a new record\'s run: what it must never do (coordinator, 24 Dec)', () => {
    const press = (el: El, actionId: string) => el.manageActionRequestedEvent(new CustomEvent('action-requested', {
        detail: { actionId }, bubbles: true, composed: true,
    }))
    const ended = async (el: El, actionId: string, kind = 'backend-succeeded-event') => {
        el.dispatchEvent(new CustomEvent(kind, { detail: { actionId } })); await tick(20)
    }
    const of = (id: string) => sent.filter((e) => e.detail.actionId === id)
    const actions = [{ id: 'save', validationRequired: true }, { id: 'refresh' }, { id: 'remove' }, { id: 'cancel' }, { id: 'back' },
        { id: 'report', sse: true }, { id: 'longJob', timeoutMillis: 300_000 }]
    const start = async (state: Record<string, unknown> = { id: null, name: 'A', notes: null }) => {
        const el = await mount(page('g', {}, { actions }), state, document.body); await tick(150)
        await answer('/notes', 200, { notes: 'x' })
        return el
    }

    it.each([['another view', (el: El) => el.applyFragment({ targetComponentId: el.id, component: page('list', {}, { actions }), state: { id: null }, action: 'Replace' } as any)],
        ['another record', (el: El) => el.applyFragment({ targetComponentId: el.id, component: page('g', {}, { actions }), state: { id: '9', name: 'Z' }, sameRecord: false, action: 'Replace' } as any)],
        ['the view closed', (el: El) => el.remove()]])(
        '1. the first action leads to %s: the waiting press is dropped, never sent against it', async (_, how) => {
            const el = await start()
            save(el); await tick(20)
            press(el, 'refresh'); await tick(20)
            how(el); await tick(150)
            await ended(el, 'save'); await tick(20)
            expect(of('refresh')).toHaveLength(0)
        })

    it('1b. the first save answers with the id (state only): the waiting press goes, with the id', async () => {
        const el = await start()
        save(el); await tick(20)
        const sentThen = sentStates(el, of('save')[0].detail.componentState, {})
        press(el, 'refresh'); await tick(20)
        el.applyFragment(carrying({ targetComponentId: el.id, state: { id: '7', name: 'A', notes: 'x' }, action: 'Replace' } as any, sentThen))
        await ended(el, 'save'); await tick(20)
        expect(of('refresh').map((e) => e.detail.componentState.id)).toEqual(['7'])
    })

    it.each([['backend-failed-event'], ['backend-cancelled-event']])('2. the first action ends with %s: the waiting press is dropped and its button is free', async (kind) => {
        const el = await start()
        const button = document.createElement('button'); el.appendChild(button)
        save(el); await tick(20)
        el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId: 'refresh', _originElement: button }, bubbles: true, composed: true }))
        await tick(20)
        expect(button.hasAttribute('data-mateu-pending')).toBe(true)
        await ended(el, 'save', kind)
        expect(button.hasAttribute('data-mateu-pending')).toBe(false)
        expect(of('refresh')).toHaveLength(0)
        // pressed again after the error: it goes (nothing in flight)
        press(el, 'refresh'); await tick(20)
        expect(of('refresh')).toHaveLength(1)
    })

    it('2b. the first action never ends: past the ceiling the waiting press is dropped and its button freed', async () => {
        const el = await start()
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
        try {
            const button = document.createElement('button'); el.appendChild(button)
            save(el); await vi.advanceTimersByTimeAsync(20)
            el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId: 'refresh', _originElement: button }, bubbles: true, composed: true }))
            await vi.advanceTimersByTimeAsync(64_000)
            expect(button.hasAttribute('data-mateu-pending')).toBe(true)
            await vi.advanceTimersByTimeAsync(2_000)
            expect(button.hasAttribute('data-mateu-pending')).toBe(false)
            expect(of('refresh')).toHaveLength(0)
        } finally { vi.useRealTimers() }
    })

    it.each([['search', 'backend-failed-event'], ['search', 'backend-cancelled-event'], ['loadPart', 'backend-failed-event'], ['report', 'backend-failed-event']])(
        'X1: %s ending with %s while the first save runs is not the run waited for: the press goes once the save answered', async (what, kind) => {
            const el = await start()
            save(el); await tick(20)
            const sentThen = sentStates(el, of('save')[0].detail.componentState, {})
            press(el, 'refresh'); await tick(20)
            await ended(el, what, kind)
            expect(of('refresh')).toHaveLength(0)
            el.applyFragment(carrying({ targetComponentId: el.id, state: { id: '7', name: 'A', notes: 'x' }, action: 'Replace' } as any, sentThen)); await tick(150)
            await ended(el, 'save')
            expect(of('refresh').map((e) => e.detail.componentState.id)).toEqual(['7'])
        })

    it('X3: a waiting action that asks for confirmation asks when its turn comes, not before, and sends the id', async () => {
        const confirmActions = [{ id: 'save', validationRequired: true },
            { id: 'remove', confirmationRequired: true, confirmationTexts: { title: 'Sure?', message: 'm', confirmationText: 'Yes', denialText: 'No' } }]
        const el = await mount(page('g', {}, { actions: confirmActions }), { name: 'A', notes: null }, document.body); await tick(150)
        await answer('/notes', 200, { notes: 'x' })
        const asked: unknown[][] = []
        const spy = vi.spyOn(el as any, 'callAfterConfirmation').mockImplementation((...a: unknown[]) => { asked.push(a) })
        save(el); await tick(20)
        const sentThen = sentStates(el, of('save')[0].detail.componentState, {})
        press(el, 'remove'); await tick(20)
        expect(asked).toHaveLength(0)
        el.applyFragment(carrying({ targetComponentId: el.id, state: { id: '7', name: 'A', notes: 'x' }, action: 'Replace' } as any, sentThen)); await tick(150)
        await ended(el, 'save')
        expect(asked).toHaveLength(1)
        expect(of('remove')).toHaveLength(0)
        ;(asked[0][1] as () => void)(); await tick(20)
        expect(of('remove')[0].detail.componentState.id).toBe('7')
        spy.mockRestore()
    })

    it.each([['cancel'], ['back']])('3. leaving (%s) is never held while a slow action runs', async (leave) => {
        const el = await start()
        save(el); await tick(20)
        press(el, leave); await tick(20)
        expect(of(leave)).toHaveLength(1)
    })

    it.each([['report'], ['longJob']])('4. a streaming or long run (%s) holds no other button', async (long) => {
        const el = await start()
        press(el, long); await tick(20)
        expect(of(long)).toHaveLength(1)
        press(el, 'refresh'); await tick(20)
        expect(of('refresh')).toHaveLength(1)
    })

    it.each([['the parent binds record 2', 'parent'], ['the first save answers with record 2 (sameRecord false)', 'answer']])(
        'W1: a press waiting on the new record is never sent for another record: %s', async (_, how) => {
            const el = await start()
            save(el); await tick(20)
            const sentThen = sentStates(el, of('save')[0].detail.componentState, {})
            const shown: string[] = []; setNotifier({ show: (m: ToastMessage) => { shown.push(m.text) } })
            press(el, 'remove'); await tick(20)
            if (how === 'parent') { el.component = page('h', {}, { actions }) as any; el.state = { id: '2', name: 'B', notes: null }; await tick(150) }
            else el.applyFragment(carrying({ targetComponentId: el.id, state: { id: '2', name: 'B' }, component: page('g', {}, { actions }), sameRecord: false, action: 'Replace' } as any, sentThen))
            await tick(150)
            if (calls.length) await answer('/notes', 200, { notes: 'two' })
            await ended(el, 'save'); await tick(20)
            expect(of('remove')).toHaveLength(0)
            // the person is told it wasn't sent
            expect(shown.some((t) => /Not sent/.test(t))).toBe(true)
        })

    it('W2: Save pressed twice on a page with no id at all, its answer bringing none: one save', async () => {
        const el = await start({ name: 'A', notes: null } as any)
        save(el); await tick(20); save(el); await tick(20)
        await ended(el, 'save'); await tick(20)
        expect(of('save')).toHaveLength(1)
    })

    it('W5: id 0 (a primitive long not saved yet) counts as no identity: a press waits for the first save', async () => {
        const el = await start({ id: 0, name: 'A', notes: null } as any)
        save(el); await tick(20)
        const sentThen = sentStates(el, of('save')[0].detail.componentState, {})
        press(el, 'refresh'); await tick(20)
        expect(of('refresh')).toHaveLength(0)
        el.applyFragment(carrying({ targetComponentId: el.id, state: { id: 7, name: 'A', notes: 'x' }, action: 'Replace' } as any, sentThen)); await tick(150)
        await ended(el, 'save'); await tick(20)
        expect(of('refresh').map((e) => e.detail.componentState.id)).toEqual([7])
        await ended(el, 'refresh')
        save(el); await tick(20)
        expect(of('save').map((e) => e.detail.componentState.id)).toEqual([0, 7])
    })

    it('W6: a waiting press from an inner form sends what that form holds when its turn comes', async () => {
        const host = await mount(page('host', {}, { actions }), { name: 'A', notes: null }, document.body)
        const slot = document.createElement('div'); (host.shadowRoot ?? host.attachShadow({ mode: 'open' })).appendChild(slot)
        slot.addEventListener('action-requested', host.actionRequestedListener)
        const inner = await mount({ id: 'inner', type: ComponentType.ServerSide, serverSideType: 'x.In', route: '', actions: [], triggers: [], children: [field('name')] }, { name: 'typed' }, slot)
        await tick(150); await answer('/notes', 200, { notes: 'x' })
        save(host); await tick(20)
        press(inner, 'remove'); await tick(20)
        expect(of('remove')).toHaveLength(0)
        inner.state = { name: 'typed later' }; await tick(20)
        await ended(host, 'save'); await tick(20)
        expect(of('remove')).toHaveLength(1)
        expect(of('remove')[0].detail.parameters.initiatorState.name).toBe('typed later')
    })

    it('Save pressed twice on a new record: one CREATE, then nothing until it ended; pressed after, one UPDATE', async () => {
        const el = await start()
        save(el); await tick(20)
        const sentThen = sentStates(el, of('save')[0].detail.componentState, {})
        save(el); await tick(20)
        expect(of('save')).toHaveLength(1)
        el.applyFragment(carrying({ targetComponentId: el.id, state: { id: '7', name: 'A', notes: 'x' }, action: 'Replace' } as any, sentThen))
        await ended(el, 'save'); await tick(20)
        expect(of('save')).toHaveLength(1)
        save(el); await tick(20)
        expect(of('save').map((e) => e.detail.componentState.id)).toEqual([null, '7'])
    })
})
