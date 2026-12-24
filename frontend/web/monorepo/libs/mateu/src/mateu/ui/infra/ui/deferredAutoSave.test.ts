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
            it(`${row}: a ${outcome} part refuses it, naming the part, and nothing is sent`, async () => {
                const el = await mount(page(actions), { id: '42', name: 'Ann' })
                await answer('/rooms', status, {})
                type(el, 'Bob')
                await tick(200)
                expect(saves()).toEqual([])
                expect(toastTexts().some((t) => t.includes('Rooms'))).toBe(true)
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
})
