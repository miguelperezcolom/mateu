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
const answer = async (url: string, status: number, body: unknown) => {
    // (a part starts after two animation frames: on a loaded machine the call may not be out yet)
    for (let waited = 0; waited < 2000 && !calls.some((c) => c.url.includes(url)); waited += 10) await tick(10)
    const i = calls.findIndex((c) => c.url.includes(url))
    expect(i, `a call to ${url}`).toBeGreaterThanOrEqual(0)
    calls.splice(i, 1)[0].answer(status, body)
    await tick(5)
}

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

const inShadow = (parent: Element) => parent.shadowRoot ?? parent.attachShadow({ mode: 'open' })

/** The island's page: a "Rooms" section that loads the editable field it holds. */
const roomsPage = (load: Record<string, unknown> = {}) => ({
    id: 'rooms-page', type: ComponentType.ServerSide, serverSideType: 'x.Rooms', route: '/rooms', actions: [], triggers: [],
    children: [{
        id: 'roomsPart', type: ComponentType.ClientSide, load: { source: { url: 'http://svc/rooms' }, resultPath: 'rooms', into: ['rooms'], ...load },
        metadata: { type: 'FormSection', title: 'Rooms' },
        children: [{ type: ComponentType.ClientSide, metadata: { type: 'FormField', fieldId: 'rooms', label: 'Rooms' }, children: [] }],
    }],
})

const hostPage = {
    id: 'host', type: ComponentType.ServerSide, serverSideType: 'x.Hotel', route: '/hotel', triggers: [], children: [],
    actions: [{ id: 'save', validationRequired: true }],
}

/**
 * The host with one island below it: `marker` makes it a level (`_level`) or an orchestrator
 * (`_embeddedMediator`); `opened: false` is a lazy tab never opened (its wrapper, nothing inside).
 */
const pageWithIsland = async (marker: '_level' | '_embeddedMediator', opened = true, load: Record<string, unknown> = {}) => {
    const host = await mount(hostPage, { id: '42', name: 'Hotel 42' }, document.body)
    const wrapper = await mount({ id: 'wrap', type: ComponentType.ServerSide, serverSideType: '', route: '', actions: [], triggers: [], children: [] },
        { id: '42', _hostSave: 'allotment', [marker]: true }, inShadow(host))
    const island = opened ? await mount(roomsPage(load), {}, inShadow(wrapper)) : undefined
    await tick(40) // after paint: the island's part is asked for
    return { host, island }
}

const save = (host: El) => host.manageActionRequestedEvent(new CustomEvent('action-requested', {
    detail: { actionId: 'save' }, bubbles: true, composed: true,
}))
const islandsSent = () => (sent[0]?.detail?.componentState as Record<string, any>)?._islands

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

for (const marker of ['_level', '_embeddedMediator'] as const) {
    describe(`a host's save with an island part (${marker === '_level' ? 'a level' : 'an orchestrator'})`, () => {
        it('pending: the save waits, then sends the LOADED value, never a blank', async () => {
            const { host } = await pageWithIsland(marker)
            for (let waited = 0; waited < 2000 && !calls.length; waited += 10) await tick(10) // (see `answer`)
            expect(calls.map((c) => c.url)).toEqual(['http://svc/rooms'])
            save(host)
            await tick(5)
            expect(sent).toHaveLength(0)
            await answer('/rooms', 200, { rooms: 7 })
            await tick(5)
            expect(sent).toHaveLength(1)
            expect(islandsSent()?.allotment).toMatchObject({ rooms: 7 })
        })

        it('failed: the save is refused, naming the part inside the island; nothing is sent', async () => {
            const { host } = await pageWithIsland(marker)
            await answer('/rooms', 500, {})
            save(host)
            await tick(5)
            expect(sent).toHaveLength(0)
            expect(toasts.map((t) => t.text).join(' ')).toContain("Rooms couldn't be loaded")
        })

        it('refused: the save is refused as not available; nothing is sent', async () => {
            const { host } = await pageWithIsland(marker)
            await answer('/rooms', 403, {})
            save(host)
            await tick(5)
            expect(sent).toHaveLength(0)
            expect(toasts.map((t) => t.text).join(' ')).toContain("Rooms isn't available to you")
        })

        it('idle (on: shown, never shown): asked for now, then the save goes with its value', async () => {
            vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
            const { host } = await pageWithIsland(marker, true, { on: 'shown' })
            expect(calls).toHaveLength(0)
            save(host)
            await tick(5)
            expect(calls.map((c) => c.url)).toEqual(['http://svc/rooms'])
            expect(sent).toHaveLength(0)
            await answer('/rooms', 200, { rooms: 3 })
            await tick(5)
            expect(islandsSent()?.allotment).toMatchObject({ rooms: 3 })
        })
    })
}

describe('an island that is not posted', () => {
    it('a tab never opened neither blocks the save nor loads', async () => {
        const { host } = await pageWithIsland('_level', false)
        save(host)
        await tick(5)
        expect(sent).toHaveLength(1)
        expect(calls).toHaveLength(0)
    })
})
