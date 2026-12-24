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
import { carrying, sentStates } from './echo.ts'

/**
 * An AutoSave never leaves text unsaved behind the one in flight (3.4): when its answer arrives and the form changed
 * since it was sent, one more goes with the newest; two forms auto-saving through one action take turns. One in
 * flight and one waiting at most per form; nothing for another record or view; a failed save is not repeated (the
 * next edit or a pressed Save tries again); an answer never overwrites what was typed after it was sent.
 */

componentRenderer.set({ renderClientSideComponent: (c: any, n: any, b: any, st: any, d: any, a: any, ad: any) => html`<span>${n.metadata?.fieldId ? String(st?.[n.metadata.fieldId]) : ''}</span>${(n.children ?? []).map((k: any) => renderComponent(c, k, b, st, d, a, ad))}` } as any)

type El = MateuComponent & Record<string, any>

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
    el.valueChangedListener(new CustomEvent('value-changed', { detail: { fieldId: 'name', value }, bubbles: true, composed: true }))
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

// what each auto-save was sent with, noted when it is SENT (an answer is read against it)
const noted = new WeakMap<CustomEvent, ReturnType<typeof sentStates>>()
document.addEventListener('server-side-action-requested', (e) => {
    const d = (e as CustomEvent).detail
    noted.set(e as CustomEvent, sentStates(d.initiator, d.componentState, d.parameters))
})
const savesSent = () => sent.filter((e) => e.detail.actionId === 'save')
/** The server answers that save: a state fragment (what it saved), then its outcome. */
const reply = async (el: El, e: CustomEvent, state: Record<string, unknown> | undefined, kind = 'backend-succeeded-event', extra: Record<string, unknown> = {}) => {
    if (state) el.applyFragment(carrying({ targetComponentId: el.id, state, action: 'Replace', ...extra } as any, noted.get(e)!))
    const initiator = (e.detail.initiator as El | undefined) ?? el
    initiator.dispatchEvent(new CustomEvent(kind, { detail: { actionId: 'save' }, bubbles: true, composed: true }))
    await tick(80)
}

describe('an answer never overwrites what was typed after it was sent', () => {
    for (const withPart of [false, true])
    for (const [how, extra] of [['a state answer', {}], ['a redraw of the same record', { sameRecord: true }]] as const)
    it(`${how}${withPart ? ', on a page with a load part' : ''}: the text typed meanwhile stays`, async () => {
        const el = await mount(page([{ id: '*' }], withPart), { id: '42', name: 'Ann' })
        if (withPart) await answer('/rooms', 200, { rooms: 7 })
        type(el, 'Bob')
        await tick(120)
        expect(savesSent()).toHaveLength(1)
        type(el, 'Carl')
        const answerState = { id: '42', name: 'Bob', ...(withPart ? { rooms: 7 } : {}) }
        await reply(el, savesSent()[0], answerState, 'backend-succeeded-event',
            how === 'a state answer' ? {} : { ...extra, component: page([{ id: '*' }], withPart) })
        expect(el.state.name).toBe('Carl')
    })
})

describe('the answer of an AutoSave lets the newer text go (one more, with the newest)', () => {
    const names = () => savesSent().map((e) => ((e.detail.parameters as any)?.initiatorState ?? e.detail.componentState).name)

    for (const star of [{ id: '*' }, { id: '*', background: true }])
    it(`text typed while it is in flight goes once it is answered${star.background ? ' (background: still one in flight)' : ''}`, async () => {
        const el = await mount(page([star], false), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        type(el, 'Carl')
        await tick(120)
        expect(names()).toEqual(['Bob']) // not sent beside the one in flight, not dropped either
        await reply(el, savesSent()[0], { id: '42', name: 'Bob' })
        expect(names()).toEqual(['Bob', 'Carl'])
        await reply(el, savesSent()[1], { id: '42', name: 'Carl' })
        expect(names()).toEqual(['Bob', 'Carl'])
    })

    it('control: nothing typed meanwhile, nothing more after the answer', async () => {
        const el = await mount(page([{ id: '*' }], false), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        await reply(el, savesSent()[0], { id: '42', name: 'Bob' })
        expect(names()).toEqual(['Bob'])
    })

    it('typed back to what was sent: nothing more (it did not change)', async () => {
        const el = await mount(page([{ id: '*' }], false), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        type(el, 'Bobx')
        type(el, 'Bob')
        await tick(120)
        await reply(el, savesSent()[0], { id: '42', name: 'Bob' })
        expect(names()).toEqual(['Bob'])
    })

    it('one in flight and one waiting per form: several ticks meanwhile give one more, with the last text', async () => {
        const el = await mount(page([{ id: '*' }], false), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        for (const t of ['Carl', 'Dan', 'Eve']) { type(el, t); await tick(120) }
        expect(names()).toEqual(['Bob'])
        await reply(el, savesSent()[0], { id: '42', name: 'Bob' })
        expect(names()).toEqual(['Bob', 'Eve'])
        await reply(el, savesSent()[1], { id: '42', name: 'Eve' })
        expect(names()).toEqual(['Bob', 'Eve'])
    })

    it('the save failed: no second try by itself; the next edit tries again', async () => {
        const el = await mount(page([{ id: '*' }], false), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        type(el, 'Carl')
        await tick(120)
        await reply(el, savesSent()[0], undefined, 'backend-failed-event')
        await tick(120)
        expect(names()).toEqual(['Bob'])
        type(el, 'Dan')
        await tick(120)
        expect(names()).toEqual(['Bob', 'Dan'])
    })

    it('another record while it waits: nothing is sent for the old one', async () => {
        const el = await mount(page([{ id: '*' }], false), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        type(el, 'Carl')
        await tick(120)
        el.component = page([{ id: '*' }], false) as any
        el.state = { id: '43', name: 'Zed' }
        await el.updateComplete
        await reply(el, savesSent()[0], undefined)
        expect(names()).toEqual(['Bob'])
    })

    it('behind a Save the user pressed: the AutoSave that came meanwhile goes after it', async () => {
        const el = await mount(page([{ id: '*' }, { id: 'save', validationRequired: true }], false), { id: '42', name: 'Ann' })
        el.state = { ...el.state, name: 'Bob' }
        el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId: 'save' }, bubbles: true, composed: true }))
        await tick(20)
        type(el, 'Carl')
        await tick(120)
        expect(names()).toEqual(['Bob'])
        await reply(el, savesSent()[0], { id: '42', name: 'Bob' })
        expect(names()).toEqual(['Bob', 'Carl'])
    })

    it('taken off the page while it is in flight and put back: what waited goes', async () => {
        const el = await mount(page([{ id: '*' }], false), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        type(el, 'Carl')
        await tick(120)
        el.remove()
        await tick(20)
        document.body.appendChild(el)
        await el.updateComplete
        await tick(120)
        expect(names()).toEqual(['Bob', 'Carl'])
    })
})

describe('two forms that auto-save through one action of their page take turns', () => {
    const form = (id: string) => ({
        id, type: ComponentType.ServerSide, serverSideType: 'x.' + id, route: '/' + id, actions: [],
        triggers: [{ type: 'AutoSave', actionId: 'save', debounceMillis: 20 }], children: [],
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
    const forms = () => savesSent().map((e) => (e.detail.parameters as any)?.initiatorState)

    it('the second waits for the first and is sent with its own state; then nothing more', async () => {
        const outer = await mountIn({ id: 'outer', type: ComponentType.ServerSide, serverSideType: 'x.Outer', route: '/outer',
            actions: [{ id: '*' }], triggers: [], children: [] }, { id: '9' }, document.body)
        const root = outer.shadowRoot!.querySelector('mateu-api-caller')!
        const a = await mountIn(form('formA'), { id: 'A1', name: 'Ann' }, root)
        const b = await mountIn(form('formB'), { id: 'B1', name: 'Ben' }, root)
        a.valueChangedListener(new CustomEvent('value-changed', { detail: { fieldId: 'name', value: 'Anna' }, bubbles: true, composed: true }))
        await tick(60)
        b.valueChangedListener(new CustomEvent('value-changed', { detail: { fieldId: 'name', value: 'Benny' }, bubbles: true, composed: true }))
        await tick(120)
        expect(forms()).toEqual([{ id: 'A1', name: 'Anna' }])
        await reply(outer, savesSent()[0], undefined)
        expect(forms()).toEqual([{ id: 'A1', name: 'Anna' }, { id: 'B1', name: 'Benny' }])
        await reply(outer, savesSent()[1], undefined)
        expect(forms()).toHaveLength(2)
    })

    it('one waiting per form, not per action: the first form typing again does not push the second out', async () => {
        const outer = await mountIn({ id: 'outer', type: ComponentType.ServerSide, serverSideType: 'x.Outer', route: '/outer',
            actions: [{ id: '*' }], triggers: [], children: [] }, { id: '9' }, document.body)
        const root = outer.shadowRoot!.querySelector('mateu-api-caller')!
        const a = await mountIn(form('formA'), { id: 'A1', name: 'Ann' }, root)
        const b = await mountIn(form('formB'), { id: 'B1', name: 'Ben' }, root)
        const typeIn = async (f: El, value: string) => {
            f.valueChangedListener(new CustomEvent('value-changed', { detail: { fieldId: 'name', value }, bubbles: true, composed: true }))
            await tick(80)
        }
        await typeIn(a, 'Anna')
        await typeIn(b, 'Benny')
        await typeIn(a, 'Annie')
        expect(forms()).toEqual([{ id: 'A1', name: 'Anna' }])
        await reply(outer, savesSent()[0], undefined)
        await reply(outer, savesSent()[1], undefined)
        expect(forms()).toEqual([{ id: 'A1', name: 'Anna' }, { id: 'B1', name: 'Benny' }, { id: 'A1', name: 'Annie' }])
    })
})

describe('control: an answer is applied where nothing was typed after it was sent', () => {
    it('the server changed the value it saved, nothing typed since: its value is shown', async () => {
        const el = await mount(page([{ id: '*' }], false), { id: '42', name: 'Ann' })
        type(el, 'Bob')
        await tick(120)
        await reply(el, savesSent()[0], { id: '42', name: 'BOB' })
        expect(el.state.name).toBe('BOB')
    })

    it('an answer to a request that did not carry this form (a push) does set the value', async () => {
        const el = await mount(page([{ id: '*' }], false), { id: '42', name: 'Ann' })
        el.applyFragment({ targetComponentId: el.id, state: { id: '42', name: 'Pushed' }, action: 'Replace' } as any)
        await tick(80)
        expect(el.state.name).toBe('Pushed')
    })
})
