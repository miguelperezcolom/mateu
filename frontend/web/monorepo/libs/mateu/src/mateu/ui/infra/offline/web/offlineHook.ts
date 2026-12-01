/**
 * The web's offline choke point (offline-sync.md §10.1) — the part that ships in the EAGER bundle,
 * so it is small and imports nothing of the offline machinery. AxiosMateuApiClient.runAction sends
 * every Mateu call through `viaOffline`; for an app that never declared offline data it is one map
 * lookup and one localStorage read.
 *
 * The machinery (webOffline.ts: the session, SQLite-in-WebAssembly, the sync UI) is imported LAZILY,
 * the first time either
 *  - an answer carries an App shell with `offline: true` (`AppDto.offline`), or
 *  - this browser remembers that the app at this base url was offline-capable (a page opened with no
 *    network must answer its very first load from the device).
 *
 * Then, exactly as the phone's MateuViewController.viaOffline: ONLINE the server is always asked
 * first and its answer observed (the shell kept, rows of changes not yet sent marked); a request the
 * offline copy covers is answered on the device when the connection is known to be down, or when the
 * server cannot be reached (offline / timeout). Anything else fails as it always did.
 */
import type UIIncrement from '@mateu/shared/apiClients/dtos/UIIncrement'

/** What the session needs of a request (the phone's `OfflineRequest`). */
export interface OfflineCall {
    route: string
    consumedRoute: string
    actionId: string
    serverSideType: string | null
    initiatorComponentId: string
    componentState: Record<string, unknown>
    parameters: Record<string, unknown>
}

export interface OfflineAnswerer {
    covers(call: OfflineCall): boolean
    /** the connection is known to be down: covered requests are answered here at once */
    offlineNow(): boolean
    observe(call: OfflineCall, increment: UIIncrement): Promise<UIIncrement>
    answer(call: OfflineCall): Promise<UIIncrement | null>
}

/** Where the app's app-level actions go (its root route and class). */
export interface OfflineApp {
    route: string
    serverSideType: string | null
}

export type OfflineStarter = (baseUrl: string, app: OfflineApp) => Promise<OfflineAnswerer | null>

/** localStorage: base url → the app that said it works offline (plain metadata, no record value). */
export const REMEMBERED_KEY = 'mateu.offline.web.apps'

const answerers = new Map<string, OfflineAnswerer>()
const starting = new Map<string, Promise<OfflineAnswerer | null>>()

const lazyStarter: OfflineStarter = async (baseUrl, app) =>
    (await import('./webOffline.ts')).startWebOffline(baseUrl, app)
let starter: OfflineStarter = lazyStarter

/** Tests: another starter (null = the real, lazily loaded one). */
export const setOfflineStarter = (s: OfflineStarter | null): void => {
    starter = s ?? lazyStarter
    answerers.clear()
    starting.clear()
}

const storage = (): Storage | null => {
    try {
        return globalThis.localStorage ?? null
    } catch {
        return null
    }
}

const remembered = (): Record<string, OfflineApp> => {
    try {
        const parsed = JSON.parse(storage()?.getItem(REMEMBERED_KEY) ?? '{}') as unknown
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, OfflineApp> : {}
    } catch {
        return {}
    }
}

/** The app at `baseUrl` works offline (or, with null, no longer does). */
export const rememberOfflineApp = (baseUrl: string, app: OfflineApp | null): void => {
    const all = remembered()
    if (app) all[baseUrl] = { route: app.route ?? '', serverSideType: app.serverSideType ?? null }
    else delete all[baseUrl]
    try {
        storage()?.setItem(REMEMBERED_KEY, JSON.stringify(all))
    } catch {
        // blocked storage: the next open learns it again from the server
    }
}

/** The app of an answer whose App shell declares offline data (`AppDto.offline: true`), else null. */
export const offlineAppOf = (increment: unknown): OfflineApp | null => {
    for (const f of ((increment as { fragments?: unknown[] } | null)?.fragments ?? []) as Record<string, unknown>[]) {
        const meta = (f?.['component'] as Record<string, unknown> | null | undefined)?.['metadata'] as Record<string, unknown> | undefined
        if (meta?.['type'] === 'App' && meta['offline'] === true) {
            return {
                route: typeof meta['rootRoute'] === 'string' ? meta['rootRoute'] as string : '',
                serverSideType: (meta['serverSideType'] as string | null | undefined) ?? null,
            }
        }
    }
    return null
}

const start = (baseUrl: string, app: OfflineApp): Promise<OfflineAnswerer | null> => {
    let s = starting.get(baseUrl)
    if (!s) {
        s = starter(baseUrl, app).then((a) => {
            if (a) answerers.set(baseUrl, a)
            else starting.delete(baseUrl)
            return a
        }, (e: unknown) => {
            console.warn('[Mateu] offline: could not start — the app works online only', (e as Error)?.name ?? '')
            starting.delete(baseUrl)
            return null
        })
        starting.set(baseUrl, s)
    }
    return s
}

/** The answerer of `baseUrl`, starting it first when this browser remembers the app works offline. */
export const offlineAnswererFor = async (baseUrl: string): Promise<OfflineAnswerer | null> => {
    const ready = answerers.get(baseUrl)
    if (ready) return ready
    const pending = starting.get(baseUrl)
    if (pending) return pending
    const app = remembered()[baseUrl]
    return app ? start(baseUrl, app) : null
}

/** Never through the offline copy: the sync's own calls, and the app-level plumbing. */
const bypasses = (call: OfflineCall): boolean => call.actionId.startsWith('_offline-')

/**
 * One Mateu call through the offline copy (see the file's header). `send` is the network call as it
 * would have run; `isUnreachable` tells a failure that means "the server cannot be reached".
 */
export const viaOffline = async (baseUrl: string, call: OfflineCall, send: () => Promise<UIIncrement>,
                                 isUnreachable: (error: unknown) => boolean): Promise<UIIncrement> => {
    if (bypasses(call)) return send()
    const answerer = await offlineAnswererFor(baseUrl)
    const covered = !!answerer && answerer.covers(call)
    if (answerer && covered && answerer.offlineNow()) {
        const local = await answerer.answer(call)
        if (local) return local
    }
    let increment: UIIncrement
    try {
        increment = await send()
    } catch (error) {
        if (answerer && covered && isUnreachable(error)) {
            const local = await answerer.answer(call)
            if (local) return local
        }
        throw error
    }
    if (answerer) return answerer.observe(call, increment).catch(() => increment)
    const app = offlineAppOf(increment)
    if (app) {
        rememberOfflineApp(baseUrl, app)
        // started in the background: this answer is not held back; the session keeps it (the shell)
        void start(baseUrl, app).then((a) => a?.observe(call, increment))
    }
    return increment
}
