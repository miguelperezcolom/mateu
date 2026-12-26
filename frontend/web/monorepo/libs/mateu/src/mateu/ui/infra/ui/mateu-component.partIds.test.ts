// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import './mateu-component'
import type { MateuComponent } from './mateu-component'
import { setNotifier, ToastMessage } from '@application/Notifier.ts'
import { pendingActions } from './pendingActions'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'

/**
 * A host's save never sends a blank for a part that has not loaded (deferred parts, A9): the
 * islands its save posts (`_islands`) gate it like its own parts — pending ones are waited for, a
 * failed or refused one refuses the save, naming the part — and their state is collected only after
 * the gate says go. Islands that are not posted (a tab never opened) neither block nor load.
 * Real elements in the document; the transport is `server-side-action-requested`, the services a
 * scripted `fetch`.
 */

const toasts: ToastMessage[] = []
const sent: CustomEvent[] = []
const recordSent = (e: Event) => sent.push(e as CustomEvent)
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))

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



/** A view with two editable parts filled by a DIRECT source (the server never sees them). */
const section = (id: string | null | undefined, field: string, url: string) => ({
    ...(id === undefined ? {} : { id }), type: ComponentType.ClientSide,
    load: { source: { url }, resultPath: field, into: [field] },
    metadata: { type: 'FormSection', title: field === 'rooms' ? 'Rooms' : 'Beds' },
    children: [{ type: ComponentType.ClientSide, metadata: { type: 'FormField', fieldId: field, label: field }, children: [] }],
})
const view = (id: string, parts: unknown[]) => ({
    id, type: ComponentType.ServerSide, serverSideType: 'x.Hotel', route: '/hotel', triggers: [], children: parts,
    actions: [{ id: 'save', validationRequired: true }],
})
const save = (el: El) => el.manageActionRequestedEvent(new CustomEvent('action-requested', {
    detail: { actionId: 'save' }, bubbles: true, composed: true,
}))
const text = (el: Element) => (el.shadowRoot ?? el).textContent ?? ''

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

describe('part ids (A16)', () => {
    it('two parts of one view with the same id: neither is fetched, both show the error, the save is refused', async () => {
        const el = await mount(view('v', [section('p', 'rooms', 'http://svc/rooms'), section('p', 'beds', 'http://svc/beds')]), {}, document.body)
        await tick(40)
        expect(calls).toHaveLength(0)
        expect(text(el).split('Two parts have the id p.').length - 1).toBe(2)
        save(el)
        await tick(5)
        expect(sent).toHaveLength(0)
        expect(toasts.map((t) => t.text).join(' ')).toContain('Two parts have the id p.')
    })

    it('a part without an id (none, or blank): not fetched, shows the error, the save is refused', async () => {
        for (const id of [undefined, null, '  ']) {
            calls.length = 0; sent.length = 0; toasts.length = 0; document.body.innerHTML = ''
            const el = await mount(view('v', [section(id, 'rooms', 'http://svc/rooms')]), {}, document.body)
            await tick(40)
            expect(calls).toHaveLength(0)
            expect(text(el)).toContain('A part that loads later needs an id.')
            save(el)
            await tick(5)
            expect(sent).toHaveLength(0)
        }
    })

    it('the same id in two views (islands) is valid: each is fetched', async () => {
        await mount(view('a', [section('p', 'rooms', 'http://svc/a')]), {}, document.body)
        await mount(view('b', [section('p', 'rooms', 'http://svc/b')]), {}, document.body)
        await tick(40)
        expect(calls.map((c) => c.url).sort()).toEqual(['http://svc/a', 'http://svc/b'])
    })
})
