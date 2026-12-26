// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { createWebOfflineController, isMediatorAnswer, type OfflineChannel, type OfflineChannelMessage } from './webOfflineController.ts'
import { offlineBannerText } from './offlineBannerText.ts'
import { offlineUi } from './offlineUi.ts'
import { fakeOfflineSession } from '../../../../../test/fakeOfflineSession.ts'
import type { Leader } from './leader.ts'
import type UIIncrement from '@mateu/shared/apiClients/dtos/UIIncrement'

const connectivityOf = (online = true) => {
    const listeners = new Set<(o: boolean) => void>()
    const c = {
        online,
        isOnline: () => c.online,
        subscribe: (l: (o: boolean) => void) => { listeners.add(l); return () => listeners.delete(l) },
        set(next: boolean) { c.online = next; for (const l of listeners) l(next) },
    }
    return c
}
const leaderOf = (leads = true): Leader & { leads: boolean, takesOver(): void } => {
    const listeners = new Set<() => void>()
    const l = {
        leads, tick: () => l.leads, isLeader: () => l.leads, stop: () => { l.leads = false },
        onLead: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
        takesOver: () => { l.leads = true; for (const listener of listeners) listener() },
    }
    return l
}
const channelPair = () => {
    const sent: OfflineChannelMessage[] = []
    const listeners = new Set<(m: OfflineChannelMessage) => void>()
    const channel: OfflineChannel & { sent: OfflineChannelMessage[], deliver(m: OfflineChannelMessage): void } = {
        sent,
        post: (m) => { sent.push(m) },
        onMessage: (l) => { listeners.add(l); return () => listeners.delete(l) },
        deliver: (m) => { for (const l of listeners) l(m) },
    }
    return channel
}
const call = (over = {}) => ({ route: '/workOrders', consumedRoute: '', actionId: '', serverSideType: null, initiatorComponentId: 'ux', componentState: {}, parameters: {}, ...over })
const tick = () => new Promise((r) => setTimeout(r, 0))

afterEach(() => offlineUi.set(null))

describe('the web\'s offline controller', () => {
    it('starts by syncing (the leader), and syncs again when the connection is back', async () => {
        const fake = fakeOfflineSession()
        const connectivity = connectivityOf()
        const c = createWebOfflineController({ session: fake.asSession(), leader: leaderOf(), channel: null, connectivity, onPageTrigger: () => () => undefined, locale: () => 'en' })
        await tick()
        expect(fake.calls).toEqual(['sync'])
        connectivity.set(false)
        connectivity.set(true)
        await tick()
        expect(fake.calls).toEqual(['sync', 'sync'])
        expect(offlineUi.get()).toBe(c.ui)
        c.stop()
        expect(offlineUi.get()).toBeNull()
    })

    it('the tab that takes over from one that died sends what is pending, with nobody coming back to it', async () => {
        const fake = fakeOfflineSession()
        const connectivity = connectivityOf(false)
        const leader = leaderOf(false)
        const c = createWebOfflineController({ session: fake.asSession(), leader, channel: null, connectivity, onPageTrigger: () => () => undefined, locale: () => 'en' })
        connectivity.set(true) // the network is back while the dead tab still counts as the leader
        await tick()
        expect(fake.calls).toEqual([])
        leader.takesOver()
        await tick()
        expect(fake.calls).toEqual(['sync'])
        // with no network there is nothing to try: the connection's return has its own trigger
        connectivity.set(false)
        leader.takesOver()
        await tick()
        expect(fake.calls).toEqual(['sync'])
        c.stop()
    })

    it('a tab that does not lead asks the leader; the leader syncs when asked, every tab re-reads on a change', async () => {
        const fake = fakeOfflineSession()
        const channel = channelPair()
        const leader = leaderOf(false)
        createWebOfflineController({ session: fake.asSession(), leader, channel, connectivity: connectivityOf(), onPageTrigger: () => () => undefined, locale: () => 'en' })
        await tick()
        expect(fake.calls).toEqual([])
        expect(channel.sent).toEqual([{ type: 'sync' }])
        channel.deliver({ type: 'sync' })
        expect(fake.calls).toEqual([])
        leader.leads = true
        channel.deliver({ type: 'sync' })
        channel.deliver({ type: 'changed' })
        await tick()
        expect(fake.calls).toEqual(['sync', 'refresh'])
        // a status change made by re-reading is not echoed back
        fake.setStatus({ pending: 3 })
        await tick()
    })

    it('a local change, or a sync ending, tells the other tabs', async () => {
        const fake = fakeOfflineSession()
        const channel = channelPair()
        const c = createWebOfflineController({ session: fake.asSession(), leader: leaderOf(), channel, connectivity: connectivityOf(), onPageTrigger: () => () => undefined, locale: () => 'en' })
        channel.sent.length = 0
        fake.setStatus({ pending: 1 })
        fake.setStatus({ syncing: true })
        fake.setStatus({ syncing: false })
        expect(channel.sent).toEqual([{ type: 'changed' }, { type: 'changed' }])
        channel.sent.length = 0
        await c.answerer.answer(call({ actionId: 'save' }))
        expect(channel.sent).toEqual([{ type: 'changed' }])
    })

    it('the page\'s triggers sync at most once every few seconds, and only online', async () => {
        const fake = fakeOfflineSession()
        let trigger = () => undefined as void
        let now = 0
        const connectivity = connectivityOf()
        createWebOfflineController({ session: fake.asSession(), leader: leaderOf(), channel: null, connectivity, onPageTrigger: (l) => { trigger = l; return () => undefined }, locale: () => 'en', now: () => now, triggerGapMs: 100 })
        trigger()
        now = 150
        trigger()
        trigger()
        connectivity.online = false
        now = 400
        trigger()
        await tick()
        expect(fake.calls).toEqual(['sync', 'sync'])
    })

    it('answers and observes through the session, noting which screen is on view and where it came from', async () => {
        const fake = fakeOfflineSession()
        const connectivity = connectivityOf()
        const c = createWebOfflineController({ session: fake.asSession(), leader: leaderOf(), channel: null, connectivity, onPageTrigger: () => () => undefined, locale: () => 'en' })
        fake.calls.length = 0
        expect(c.answerer.covers(call())).toBe(true)
        expect(c.answerer.offlineNow()).toBe(false)
        const inc = { fragments: [] } as unknown as UIIncrement
        expect(await c.answerer.observe(call(), inc)).toBe(inc)
        await c.answerer.observe(call({ consumedRoute: '_empty' }), inc)
        await c.answerer.observe(call({ actionId: 'search' }), inc)
        expect(await c.answerer.answer(call())).toEqual({ fragments: [] })
        expect(await c.answerer.answer(call({ actionId: 'nothing' }))).toBeNull()
        expect(fake.calls).toEqual(['observe', 'screen /workOrders false', 'observe', 'keep shell', 'observe', 'answer ', 'screen /workOrders true', 'answer nothing'])
        connectivity.set(false)
        expect(c.answerer.offlineNow()).toBe(true)
    })

    it('the banner says what the copy is while offline: how old, not synced, or that changes are kept', async () => {
        const fake = fakeOfflineSession()
        const connectivity = connectivityOf()
        const c = createWebOfflineController({ session: fake.asSession(), leader: leaderOf(), channel: null, connectivity, onPageTrigger: () => () => undefined, locale: () => 'en' })
        expect(offlineBannerText()).toBeNull()
        connectivity.set(false)
        expect(offlineBannerText()).toBe('Offline — your changes are kept on this device')
        fake.setScreen({ dataset: 'wo', local: true, notSynced: true })
        expect(offlineBannerText()).toBe('Offline — data from 5 min ago · Not synced')
        fake.setStatus({ active: false })
        expect(offlineBannerText()).toBeNull()
        c.stop()
        expect(offlineBannerText()).toBeNull()
    })

    it('the UI port: Sync now, connectivity, locale, the route opener', async () => {
        const fake = fakeOfflineSession()
        const opened: string[] = []
        const connectivity = connectivityOf()
        const c = createWebOfflineController({ session: fake.asSession(), leader: leaderOf(), channel: null, connectivity, onPageTrigger: () => () => undefined, locale: () => 'es', openRoute: (r) => opened.push(r) })
        await c.ui.syncNow()
        expect(c.ui.online()).toBe(true)
        expect(c.ui.locale()).toBe('es')
        const seen: boolean[] = []
        c.ui.onConnectivity((o) => seen.push(o))()
        c.ui.openRoute!('x')
        expect(opened).toEqual(['x'])
        expect(offlineUi.texts().syncNow).toBe('Sincronizar ahora')
    })

    it('the crud mediator a route\'s first load answers is kept, and answers that load offline aimed at the sub-route', async () => {
        const answered: unknown[] = []
        const fake = fakeOfflineSession({
            packOf: (route: string) => (route.startsWith('/workOrders') ? { route: '/workOrders' } : null),
            answer: async (r: unknown) => { answered.push(r); return { fragments: [] } },
        })
        const c = createWebOfflineController({ session: fake.asSession(), leader: leaderOf(), channel: null, connectivity: connectivityOf(), onPageTrigger: () => () => undefined, locale: () => 'en' })
        const mediator = { fragments: [{ targetComponentId: 'ux_root', state: { _route: '', _componentRoute: '/workOrders' },
            component: { type: 'ServerSide', id: 'ux_root_app', children: [{ type: 'ClientSide', id: 'ux_root_cs', metadata: { type: 'App', variant: 'MEDIATOR' } }] } }] } as unknown as UIIncrement
        expect(isMediatorAnswer(mediator)).toBe(true)
        expect(isMediatorAnswer({ fragments: [] })).toBe(false)
        const first = call({ serverSideType: 'Shell', initiatorComponentId: 'ux_root' })
        await c.answerer.observe(first, mediator)
        await c.answerer.observe(call({ consumedRoute: '/workOrders' }), { fragments: [] } as unknown as UIIncrement)
        expect(fake.calls.filter((x) => x.startsWith('keep'))).toEqual(['keep mediator:workOrders||Shell'])
        const offline = await c.answerer.answer(call({ route: '/workOrders/k1/edit', serverSideType: 'Shell', initiatorComponentId: 'ux_other' })) as unknown as { fragments: Record<string, any>[] }
        expect(offline.fragments[0].targetComponentId).toBe('ux_other')
        expect(offline.fragments[0].component.id).toBe('ux_other_app')
        expect(offline.fragments[0].state._route).toBe('/k1/edit')
        const sub = async (route: string) => ((await c.answerer.answer(call({ route, serverSideType: 'Shell', initiatorComponentId: 'ux_root' }))) as unknown as { fragments: Record<string, any>[] }).fragments[0].state._route
        expect(await sub('/workOrders')).toBe('')
        expect(await sub('/workOrders/new')).toBe('/new')
        expect(await sub('/workOrders/k2')).toBe('/k2')
        expect(answered).toEqual([])
        // not kept for that entry: the session answers
        await c.answerer.answer(call({ consumedRoute: '/workOrders', serverSideType: 'WorkOrders' }))
        expect(answered).toHaveLength(1)
    })

    it('record actions sent from the mediator at the crud\'s route reach the session at the record\'s route', async () => {
        const answered: { route: string, actionId: string }[] = []
        const fake = fakeOfflineSession({
            packOf: (route: string) => (route.startsWith('/workOrders') ? { route: '/workOrders' } : null),
            answer: async (r: { route: string, actionId: string }) => { answered.push(r); return { fragments: [] } },
        })
        const c = createWebOfflineController({ session: fake.asSession(), leader: leaderOf(), channel: null, connectivity: connectivityOf(), onPageTrigger: () => () => undefined, locale: () => 'en' })
        await c.answerer.answer(call({ actionId: 'edit', componentState: { id: 'k1', title: 'x' } }))
        await c.answerer.answer(call({ actionId: 'save', componentState: { id: 'k1' } }))
        await c.answerer.answer(call({ actionId: 'cancel-edit', componentState: { _route: '/k1/edit' } }))
        await c.answerer.answer(call({ actionId: 'delete', componentState: { id: '' } }))
        await c.answerer.answer(call({ actionId: 'new', componentState: { _route: 'list' } }))
        await c.answerer.answer(call({ route: '/workOrders/k3', actionId: 'save', componentState: { id: 'k1' } }))
        await c.answerer.answer(call({ route: '/elsewhere', actionId: 'save', componentState: { id: 'k1' } }))
        expect(answered.map((r) => `${r.actionId} ${r.route}`)).toEqual([
            'edit /workOrders/k1', 'save /workOrders/k1/edit', 'cancel-edit /workOrders/k1/edit', 'delete /workOrders', 'new /workOrders',
            'save /workOrders/k3', 'save /elsewhere',
        ])
    })

    it('a page opened offline at a route never opened online gets the last app shell, aimed at that route', async () => {
        const fake = fakeOfflineSession({ answer: async () => null })
        const c = createWebOfflineController({ session: fake.asSession(), leader: leaderOf(), channel: null, connectivity: connectivityOf(), onPageTrigger: () => () => undefined, locale: () => 'en' })
        const shell = { fragments: [{ targetComponentId: '_ux', component: { type: 'ClientSide', id: '_ux_shell', metadata: { type: 'App', homeRoute: '/workOrders' } } }] } as unknown as UIIncrement
        expect(await c.answerer.answer(call({ consumedRoute: '_empty', initiatorComponentId: '_ux' }))).toBeNull()
        await c.answerer.observe(call({ consumedRoute: '_empty', initiatorComponentId: '_ux' }), shell)
        const answered = await c.answerer.answer(call({ route: '/workOrders/new', consumedRoute: '_empty', initiatorComponentId: '_ux2' })) as unknown as { fragments: Record<string, any>[] }
        expect(answered.fragments[0].targetComponentId).toBe('_ux2')
        expect(answered.fragments[0].component.id).toBe('_ux2_shell')
        expect(answered.fragments[0].component.metadata.homeRoute).toBe('/workOrders/new')
        // a content load is not a shell load
        expect(await c.answerer.answer(call({ route: '/x' }))).toBeNull()
    })

    it('after a sync, the screens whose mediator is not kept are loaded once online in the background', async () => {
        const fake = fakeOfflineSession()
        const loaded: string[] = []
        const connectivity = connectivityOf()
        createWebOfflineController({ session: fake.asSession(), leader: leaderOf(), channel: null, connectivity, onPageTrigger: () => () => undefined, locale: () => 'en',
            appServerSideType: 'Shell', prefetch: async (route) => { loaded.push(route); if (route === '/inspections') throw new Error('down') } })
        await (fake.asSession() as unknown as { keepStructure(k: string, v: unknown): Promise<void> }).keepStructure('mediator:workOrders||Shell', { increment: {} })
        fake.setStatus({ syncing: true })
        fake.setStatus({ syncing: false })
        await tick(); await tick()
        expect(loaded).toEqual(['/inspections'])
        // a failed one is tried again after the next sync; a kept one never
        fake.setStatus({ syncing: true })
        fake.setStatus({ syncing: false })
        await tick(); await tick()
        expect(loaded).toEqual(['/inspections', '/inspections'])
        connectivity.online = false
        fake.setStatus({ syncing: true })
        fake.setStatus({ syncing: false })
        await tick()
        expect(loaded).toHaveLength(2)
    })
})
