/**
 * The web's offline operation of one UI, wired (offline-sync.md §7, §10.1) — what the phone's
 * MateuViewController.viaOffline + OfflineHost do, for the page:
 *
 *  - the ANSWERER the choke point (offlineHook.ts) asks: covered requests answered by the session,
 *    online answers observed; every screen load tells the session which screen is on view and
 *    whether it came from the device (the stale / first-use / "Not synced" line);
 *  - the SYNC TRIGGERS: the start, the connection back (`online` + our own reachability), the tab
 *    shown again or focused (at most once every few seconds), Sync now. Only the LEADER tab syncs
 *    (leader.ts); another tab asks it over the BroadcastChannel, and every tab re-reads the shared
 *    database when one says it changed something;
 *  - the BANNER's words while offline (offlineBannerText.ts) and the UI port the indicator and the
 *    Sync panel read (offlineUi.ts).
 *
 * Pure over ports, so it is tested without a browser; webOffline.ts supplies the real ones.
 */
import { trimSlashes } from '../localAnswers.ts'
import type UIIncrement from '@mateu/shared/apiClients/dtos/UIIncrement'
import type { OfflineRequest, OfflineScreen, OfflineSession, OfflineStatus } from '../offlineSession.ts'
import type { OfflineAnswerer, OfflineCall } from './offlineCall.ts'
import type { Leader } from './leader.ts'
import { setOfflineBannerText } from './offlineBannerText.ts'
import { offlineRouteOf } from '../localAnswers.ts'
import { offlineUi, type OfflineUi } from './offlineUi.ts'

export interface OfflineChannel {
    post(message: OfflineChannelMessage): void
    onMessage(listener: (message: OfflineChannelMessage) => void): () => void
}

export type OfflineChannelMessage = { type: 'sync' } | { type: 'changed' }

export interface WebOfflineControllerPorts {
    session: OfflineSession
    leader: Leader
    channel: OfflineChannel | null
    connectivity: { isOnline(): boolean, subscribe(listener: (online: boolean) => void): () => void }
    /** the page's own triggers (window `online`, the tab shown again / focused); returns the unsubscriber */
    onPageTrigger(listener: () => void): () => void
    locale(): string | undefined
    openRoute?(route: string): void
    now?: () => number
    /** the least time between two syncs the page itself triggers (focus, visibility) */
    triggerGapMs?: number
    /**
     * Loads a route ONLINE as the shell's content would (consumed `''`, the app's class), through the
     * choke point — so a crud's mediator is kept although the user never opened that screen online.
     */
    prefetch?: (route: string) => Promise<unknown>
    /** the app's class (the shell's content loads name it) */
    appServerSideType?: string | null
}

export interface WebOfflineController {
    answerer: OfflineAnswerer
    ui: OfflineUi
    stop(): void
}

const WRITES = new Set(['save', 'create', 'delete'])
const RECORD_ACTIONS = new Set(['edit', 'save', 'cancel-edit', 'delete'])

const isLoad = (call: OfflineCall): boolean => call.actionId === '' || call.actionId === '__load__'
const isShellLoad = (call: OfflineCall): boolean => call.actionId === '' && call.consumedRoute === '_empty'

type Json = Record<string, unknown>

/** Whether an answer draws a crud MEDIATOR (a ClientSide App, variant MEDIATOR, inside its ServerSide). */
export const isMediatorAnswer = (increment: unknown): boolean => {
    let found = false
    const walk = (n: unknown): void => {
        if (found || !n || typeof n !== 'object') return
        if (Array.isArray(n)) { n.forEach(walk); return }
        const meta = (n as Json)['metadata'] as Json | undefined
        if (meta?.['type'] === 'App' && meta['variant'] === 'MEDIATOR') { found = true; return }
        Object.values(n as Json).forEach(walk)
    }
    walk((increment as Json | null)?.['fragments'])
    return found
}


/** A kept answer aimed at another initiator: its fragments and the ids made from that initiator move. */
const reaimed = (increment: Json, from: string, to: string): Json => {
    if (!from || from === to) return increment
    const swap = (v: unknown, key?: string): unknown => {
        if (typeof v === 'string' && (key === 'id' || key === 'targetComponentId')) return v === from ? to : v.startsWith(`${from}_`) ? to + v.slice(from.length) : v
        if (Array.isArray(v)) return v.map((x) => swap(x))
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v as Json).map(([k, x]) => [k, k === 'state' || k === 'data' ? x : swap(x, k)]))
        return v
    }
    return swap(increment) as Json
}

const requestOf = (call: OfflineCall): OfflineRequest => ({
    route: call.route,
    consumedRoute: call.consumedRoute,
    actionId: call.actionId,
    serverSideType: call.serverSideType,
    initiatorComponentId: call.initiatorComponentId,
    componentState: call.componentState,
    parameters: call.parameters,
})

export const createWebOfflineController = (ports: WebOfflineControllerPorts): WebOfflineController => {
    const { session, leader, channel, connectivity } = ports
    const now = ports.now ?? Date.now
    const gap = ports.triggerGapMs ?? 5_000
    let lastTrigger = 0
    let screen: OfflineScreen | null = null
    let applyingRemote = false
    let seen: Pick<OfflineStatus, 'pending' | 'attention' | 'syncing'> | null = null

    const syncNow = async (): Promise<void> => {
        if (!leader.tick()) {
            channel?.post({ type: 'sync' })
            return
        }
        await session.sync()
    }

    const triggered = () => {
        if (!connectivity.isOnline()) return
        const at = now()
        if (at - lastTrigger < gap) return
        lastTrigger = at
        void syncNow()
    }

    /** What the banner says while there is no connection (null = its own words). */
    const bannerText = (): string | null => {
        if (!session.active) return null
        const online = connectivity.isOnline()
        if (online) return null
        const t = session.texts
        const line = session.screenLine(screen, online) ?? session.offlineLine() ?? { kind: 'stale', text: t.workingOffline }
        return screen?.notSynced ? `${line.text} · ${t.notSynced}` : line.text
    }
    const refreshBanner = () => setOfflineBannerText(bannerText())

    /**
     * After a sync, the screens of the manifest whose crud mediator is not kept yet are loaded once in
     * the background, so they open offline even if the user never opened them online.
     */
    const prefetched = new Set<string>()
    const prefetchMediators = async () => {
        if (!ports.prefetch || !connectivity.isOnline()) return
        for (const route of session.offlineRoutes()) {
            const key = `mediator:${trimSlashes(route)}||${ports.appServerSideType ?? ''}`
            if (prefetched.has(key)) continue
            prefetched.add(key)
            if (await session.keptStructure(key)) continue
            await ports.prefetch(route).catch(() => prefetched.delete(key))
        }
    }

    const stops: (() => void)[] = []
    stops.push(session.subscribe((status) => {
        const before = seen
        seen = { pending: status.pending, attention: status.attention, syncing: status.syncing }
        refreshBanner()
        if (before?.syncing && !status.syncing) void prefetchMediators()
        if (applyingRemote || !before) return
        const syncEnded = before.syncing && !status.syncing
        const countsMoved = before.pending !== status.pending || before.attention !== status.attention
        if (syncEnded || countsMoved) channel?.post({ type: 'changed' })
    }))
    stops.push(session.subscribeScreen((next) => {
        screen = next
        refreshBanner()
    }))
    stops.push(connectivity.subscribe((online) => {
        refreshBanner()
        if (online) {
            lastTrigger = now()
            void syncNow()
        }
    }))
    // the connection may have come back while the tab that led was already dead: nobody sent then
    stops.push(leader.onLead(() => { if (connectivity.isOnline()) void session.sync() }))
    stops.push(ports.onPageTrigger(triggered))
    if (channel) {
        stops.push(channel.onMessage((message) => {
            if (message.type === 'sync') {
                if (leader.tick()) void session.sync()
                return
            }
            applyingRemote = true
            void session.refresh().finally(() => { applyingRemote = false })
        }))
    }

    /**
     * The web's renderer reaches a crud's screens through its MEDIATOR (the first load of the route
     * answers the crud orchestrator, which then loads the screen and claims view / new / edit / save);
     * the pack carries the screens, not the mediator. Its online answer — structure and routing state,
     * no record value — is kept per route, and answers that load offline with the sub-route asked.
     */
    const mediatorKey = (call: OfflineCall): string | null => {
        const pack = session.packOf(call.route)
        return pack ? `mediator:${trimSlashes(pack.route)}|${call.consumedRoute}|${call.serverSideType ?? ''}` : null
    }
    const keepMediator = async (call: OfflineCall, increment: UIIncrement) => {
        if (!isLoad(call) || isShellLoad(call) || !isMediatorAnswer(increment)) return
        const key = mediatorKey(call)
        if (key) await session.keepStructure(key, { initiator: call.initiatorComponentId, increment })
    }
    const keptMediator = async (call: OfflineCall): Promise<UIIncrement | null> => {
        if (!isLoad(call) || isShellLoad(call)) return null
        const key = mediatorKey(call)
        const kept = key ? await session.keptStructure(key) as { initiator?: string, increment?: Json } | null : null
        const pack = session.packOf(call.route)
        const at = pack ? offlineRouteOf(pack, call.route) : null
        if (!kept?.increment || !at) return null
        const sub = at.kind === 'list' ? '' : at.kind === 'create' ? '/new' : at.kind === 'edit' ? `/${at.key}/edit` : `/${at.key}`
        const answer = reaimed(JSON.parse(JSON.stringify(kept.increment)) as Json, kept.initiator ?? '', call.initiatorComponentId)
        for (const f of (answer['fragments'] as Json[] | undefined) ?? []) {
            const state = f['state'] as Json | null | undefined
            if (state && '_route' in state) f['state'] = { ...state, _route: sub }
        }
        return answer as unknown as UIIncrement
    }

    /**
     * The web's crud sends its record actions (edit / save / cancel-edit / delete) from the MEDIATOR,
     * at the crud's own route, with the record in the state; the session reads the record from the
     * route (as the phone sends it). The record route is rebuilt from the mediator's `_route`, else
     * from the record's key.
     */
    const routed = (call: OfflineCall): OfflineRequest => {
        const request = requestOf(call)
        if (isLoad(call)) return request
        const pack = session.packOf(call.route)
        if (!pack || offlineRouteOf(pack, call.route)?.kind !== 'list') return request
        const base = `/${trimSlashes(pack.route)}`
        const sub = call.componentState['_route']
        if (typeof sub === 'string' && /^\/[^/]+(\/edit)?$/.test(sub) && sub !== '/new') return { ...request, route: base + sub }
        if (!RECORD_ACTIONS.has(call.actionId)) return request
        const key = call.componentState[session.keyFieldOf(call.route)]
        if (key === null || key === undefined || key === '') return request
        const edit = call.actionId === 'save' || call.actionId === 'cancel-edit'
        return { ...request, route: `${base}/${encodeURIComponent(String(key))}${edit ? '/edit' : ''}` }
    }

    /**
     * The app shell is kept per route by the session; a page opened offline at a route never opened
     * online (a deep link, a record created offline) gets the last shell kept, aimed at it — the shell
     * is the same app whatever route it opened at, and its content follows the URL.
     */
    const keepShell = async (call: OfflineCall, increment: UIIncrement) => {
        if (isShellLoad(call)) await session.keepStructure('shell', { initiator: call.initiatorComponentId, route: call.route, increment })
    }
    const keptShell = async (call: OfflineCall): Promise<UIIncrement | null> => {
        if (!isShellLoad(call)) return null
        const kept = await session.keptStructure('shell') as { initiator?: string, route?: string, increment?: Json } | null
        if (!kept?.increment) return null
        const answer = reaimed(JSON.parse(JSON.stringify(kept.increment)) as Json, kept.initiator ?? '', call.initiatorComponentId)
        // the shell opens at its home route: the one it was kept at becomes the one asked
        const keptHome = `/${trimSlashes(kept.route ?? '')}`
        for (const f of (answer['fragments'] as Json[] | undefined) ?? []) {
            const meta = (f['component'] as Json | null | undefined)?.['metadata'] as Json | undefined
            if (meta?.['type'] === 'App' && meta['homeRoute'] === keptHome) meta['homeRoute'] = `/${trimSlashes(call.route)}`
        }
        return answer as unknown as UIIncrement
    }

    const answerer: OfflineAnswerer = {
        covers: (call) => session.covers(requestOf(call)),
        offlineNow: () => !connectivity.isOnline(),
        async observe(call, increment) {
            const out = await session.observe(requestOf(call), increment) as UIIncrement
            await keepMediator(call, out)
            await keepShell(call, out)
            if (isLoad(call) && !isShellLoad(call)) await session.noteScreen(call.route, false)
            return out
        },
        async answer(call) {
            const local = (await keptMediator(call)) ?? (await session.answer(routed(call)) as UIIncrement | null) ?? await keptShell(call)
            if (local && isLoad(call) && !isShellLoad(call)) await session.noteScreen(call.route, true)
            if (local && WRITES.has(call.actionId)) channel?.post({ type: 'changed' })
            return local
        },
    }

    const ui: OfflineUi = {
        session,
        online: () => connectivity.isOnline(),
        onConnectivity: (listener) => connectivity.subscribe(listener),
        syncNow,
        locale: ports.locale,
        ...(ports.openRoute ? { openRoute: ports.openRoute } : {}),
    }
    offlineUi.set(ui)
    refreshBanner()
    lastTrigger = now()
    void syncNow()

    return {
        answerer,
        ui,
        stop() {
            for (const s of stops) s()
            leader.stop()
            if (offlineUi.get() === ui) offlineUi.set(null)
            setOfflineBannerText(null)
        },
    }
}
