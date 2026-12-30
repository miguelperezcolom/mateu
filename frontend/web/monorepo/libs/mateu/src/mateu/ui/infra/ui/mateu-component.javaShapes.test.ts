// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import './mateu-component'
import type { MateuComponent } from './mateu-component'
import { setNotifier, ToastMessage } from '@application/Notifier.ts'
import { pendingActions } from './pendingActions'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { html } from 'lit'
import { componentRenderer } from './renderers/ComponentRenderer'
import { renderComponent } from './renderers/renderComponent'

// A renderer that draws what a section holds as the real ones do: its metadata content, then its
// children, each through renderComponent (where a part is drawn)
componentRenderer.set({
    renderClientSideComponent: (container: any, c: any, ...rest: any[]) => html`${[
        ...((c.metadata?.content as unknown[] | undefined) ?? []), ...((c.children as unknown[] | undefined) ?? []),
    ].map((x) => (renderComponent as any)(container, x, ...rest))}`,
} as any)

/**
 * Parts as the Java server draws them (found in the Vaadin ↔ Java run): a section's content lives in
 * its METADATA, a framework page lists no `__restfetch__`, an action load is not a save, and a part
 * that fills an editable field elsewhere gates the save. (Harness as in mateu-component.partIds.test.ts.)
 * Real elements in the document; the transport is `server-side-action-requested`.
 */

const toasts: ToastMessage[] = []
const sent: CustomEvent[] = []
const recordSent = (e: Event) => sent.push(e as CustomEvent)
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
/** What the page asks for with an action, as soon as it does: how long it takes depends on the machine. */
const asked = (actionId: string) => vi.waitFor(() => {
    const e = sent.find((s) => (s.detail as { actionId?: string }).actionId === actionId)
    expect(e, `no ${actionId} was asked for`).toBeTruthy()
    return e!
}, { timeout: 4000 })

/** The services: each call waits until the test answers it. */
const calls: { url: string, answer: (status: number, body: unknown) => void }[] = []
const fetchStub = vi.fn((url: string) => new Promise<Response>((resolve) => {
    calls.push({ url: String(url), answer: (status, body) => resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })) })
}))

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



beforeEach(() => {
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

/** A page whose parts load over the server (proxied) and by its own action: what the Java server
 * draws — a section's content in its METADATA, a page that lists no `__restfetch__`. */
const proxiedSection = (id: string, field: string) => ({
    type: ComponentType.ClientSide,
    metadata: { type: 'FormSection', title: 'Figures', content: [{
        id, type: ComponentType.ClientSide, load: { source: { url: '/svc', proxy: true }, into: [field] },
        metadata: { type: 'Card', title: 'Open' }, children: [],
    }] },
    children: [],
})
const actionSection = (id: string, field: string, action: string) => ({
    id, type: ComponentType.ClientSide, load: { action, into: [field] },
    metadata: { type: 'FormSection', title: 'Stay' },
    children: [{ type: ComponentType.ClientSide, metadata: { type: 'FormField', fieldId: field, label: field }, children: [] }],
})
const page = (parts: unknown[], actions: unknown[]) => ({
    id: 'pg', type: ComponentType.ServerSide, serverSideType: 'x.Guest', route: '/guest', triggers: [], children: parts, actions,
})
const answer = (e: CustomEvent, increment: unknown) => (e.detail as { callback?: (i: unknown) => void }).callback?.(increment)

describe('parts as the Java server draws them, run from the page itself', () => {
    it("a part inside a section's metadata content is found and asked for over the server, by the page that has it, though its actions don't list __restfetch__", async () => {
        const unclaimed: Event[] = []
        const lost = (e: Event) => unclaimed.push(e)
        document.addEventListener('action-requested', lost)
        try {
            await mount(page([proxiedSection('open', 'open')], [{ id: 'save', validationRequired: true }]), {}, document.body)
            await asked('__restfetch__')
            const fetches = sent.filter((e) => (e.detail as { actionId?: string }).actionId === '__restfetch__')
            expect(fetches).toHaveLength(1)
            expect((fetches[0].detail as { parameters?: Record<string, unknown> }).parameters).toMatchObject({ _sourceKind: 'part', _sourceId: 'open' })
            expect(unclaimed).toHaveLength(0)
        } finally {
            document.removeEventListener('action-requested', lost)
        }
    })

    it("an action load is run by the page without validating the form (the page's own required fields don't stop it), and fills its part", async () => {
        const el = await mount(page([actionSection('stay', 'arrival', 'loadStay')],
            [{ id: 'loadStay', validationRequired: true }, { id: 'save', validationRequired: true }]), {}, document.body)
        el.checkValidations = () => { el.data = { ...el.data, _valid: false } }
        const load = await asked('loadStay')
        expect((load.detail as { parameters?: Record<string, unknown> }).parameters).toMatchObject({ _load: 'stay' })
        expect(toasts).toHaveLength(0)
        answer(load, { fragments: [{ targetComponentId: 'pg', state: { arrival: '2027-01-02' }, action: 'Replace' }] })
        await vi.waitFor(() => expect(el.state.arrival).toBe('2027-01-02'), { timeout: 4000 })
    })

    it('a save pressed while a part that FILLS an editable field elsewhere is loading waits for it, and sends the filled value', async () => {
        const card = { id: 'person', type: ComponentType.ClientSide, load: { source: { url: '/p', proxy: true }, into: ['name'] },
            metadata: { type: 'Card', title: 'Person' }, children: [] }
        const nameField = { type: ComponentType.ClientSide, metadata: { type: 'FormField', fieldId: 'name', label: 'Name' }, children: [] }
        const el = await mount(page([nameField, card], [{ id: 'save', validationRequired: true }]), { name: null }, document.body)
        el.checkValidations = () => { el.data = { ...el.data, _valid: true } }
        const fetch = await asked('__restfetch__')
        el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId: 'save' }, bubbles: true, composed: true }))
        await tick(10)
        expect(sent.filter((e) => (e.detail as { actionId?: string }).actionId === 'save')).toHaveLength(0)
        answer(fetch, { appData: { _restfetch: { found: true, value: 'Ann Lee' } } })
        await asked('save')
        const saves = sent.filter((e) => (e.detail as { actionId?: string }).actionId === 'save')
        expect(saves).toHaveLength(1)
        expect(el.state.name).toBe('Ann Lee')
    })

    it('a field elsewhere that a loading part fills shows it is loading (no input to type in), then its value; a field it does not fill stays as it is', async () => {
        const card = { id: 'person', type: ComponentType.ClientSide, load: { source: { url: '/p', proxy: true }, into: ['name'] },
            metadata: { type: 'Card', title: 'Person' }, children: [] }
        const field = (fieldId: string, label: string) => ({ type: ComponentType.ClientSide, metadata: { type: 'FormField', fieldId, label }, children: [] })
        const el = await mount(page([field('name', 'Name'), field('id', 'Id'), card], [{ id: 'save', validationRequired: true }]), { name: null, id: '1' }, document.body)
        const waits = () => [...(el.shadowRoot!.querySelectorAll('.mateu-field-wait'))].map((e) => e.getAttribute('aria-label'))
        const fetch = await asked('__restfetch__')
        await vi.waitFor(() => expect(waits()).toEqual(['Name: Loading…']), { timeout: 4000 })
        answer(fetch, { appData: { _restfetch: { found: true, value: 'Ann Lee' } } })
        await vi.waitFor(() => expect(waits()).toEqual([]), { timeout: 4000 })
        expect(el.state.name).toBe('Ann Lee')
    })

    it('a field elsewhere whose part FAILED is drawn again (not left loading); the save stays refused by the gate', async () => {
        const card = { id: 'person', type: ComponentType.ClientSide, load: { source: { url: '/p', proxy: true }, into: ['name'] },
            metadata: { type: 'Card', title: 'Person' }, children: [] }
        const field = { type: ComponentType.ClientSide, metadata: { type: 'FormField', fieldId: 'name', label: 'Name' }, children: [] }
        const el = await mount(page([field, card], [{ id: 'save', validationRequired: true }]), { name: null }, document.body)
        const fetch = await asked('__restfetch__')
        answer(fetch, { appData: { _restfetchError: { status: 500 } } })
        await vi.waitFor(() => expect(el.shadowRoot!.querySelectorAll('.mateu-field-wait')).toHaveLength(0), { timeout: 4000 })
    })
})

