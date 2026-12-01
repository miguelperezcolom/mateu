/**
 * The web's offline machinery, started LAZILY by offlineHook.ts for an app that declares offline
 * data (offline-sync.md §10.1): this module and everything it imports — the session, the SQLite
 * worker, WebCrypto, the sync UI — is a chunk of its own, never in the eager bundle.
 *
 * It only plugs the browser in: the session (the phone's OfflineSession, unchanged) over the web's
 * databases (webDatabases.ts), the app's Mateu calls through the page's own api client (its
 * credentials, quiet, in the background), the owner of the copy (webOwner.ts), the files of offline
 * records in IndexedDB uploaded at sync time through the page's uploader, the leader tab, the
 * BroadcastChannel, the page's triggers and the UI elements. The behaviour is
 * webOfflineController.ts (tested); this wiring is exercised end to end by e2e/web-offline-probe.mjs.
 */
import { mateuApiClient } from '@infra/http/AxiosMateuApiClient.ts'
import { connectivity } from '@infra/http/connectivity.ts'
import { classifyRequestFailure } from '@infra/http/requestPolicy.ts'
import { getAuthToken } from '@infra/http/authToken.ts'
import { credentialHeadersFor } from '@infra/http/credentialScope.ts'
import { underPublicBase } from '@infra/http/publicBase.ts'
import { readAuthSession } from '@infra/auth/authSession.ts'
import { notify } from '@application/Notifier.ts'
import { uploadFile, UploadError, xhrTransport } from '@infra/ui/fileUploader.ts'
import type UIIncrement from '@mateu/shared/apiClients/dtos/UIIncrement'
import { OfflineSession } from '../offlineSession.ts'
import { createUuidV7, parseLocalFileRef, type ClassifiedFailure, type OfflineFiles, type QueuedAction } from '../engine.ts'
import { safeFileId, type FileBytes } from '../localFiles.ts'
import { digest } from '../digest.ts'
import { idbKv, type IdbKv } from './idbKv.ts'
import { keysFor, secureRandom, webCodec } from './webCrypto.ts'
import { createWebDatabases, localMeta } from './webDatabases.ts'
import { WorkerSql } from './workerSql.ts'
import { webOwnerOf } from './webOwner.ts'
import { createLeader } from './leader.ts'
import { createWebOfflineController, type OfflineChannel, type OfflineChannelMessage } from './webOfflineController.ts'
import { rememberOfflineApp, type OfflineAnswerer, type OfflineApp } from './offlineHook.ts'
import { pageLocale } from './offlineUi.ts'
import './mateu-sync-indicator.ts'
import { mountSyncPanel } from './mateu-sync-panel.ts'

const tabId = Math.random().toString(36).slice(2) + Date.now().toString(36)

/** Who the page acts as now (webOwner.ts). */
const currentOwner = (): string | null => {
    const session = readAuthSession()
    return webOwnerOf({ idToken: session?.idToken, accessToken: getAuthToken(), issuer: session?.issuer, signedIn: !!session })
}

/** The SQL worker, started once per page; null when the browser cannot hold its databases. */
let sqlWorker: Promise<WorkerSql | null> | null = null
const sqlOf = (): Promise<WorkerSql | null> => {
    if (!sqlWorker) {
        sqlWorker = (async () => {
            if (typeof Worker === 'undefined' || !('storage' in navigator) || !('locks' in navigator)) return null
            try {
                const worker = new Worker(new URL('./sqliteWorker.ts', import.meta.url), { type: 'module', name: 'mateu-offline-db' })
                worker.addEventListener('message', (event: MessageEvent) => {
                    const data = event.data as { type?: string, urls?: unknown } | null
                    if (data?.type === 'mateu-resources' && Array.isArray(data.urls)) warmServiceWorker(data.urls.filter((u): u is string => typeof u === 'string'))
                })
                const sql = new WorkerSql(worker)
                if (await sql.available()) {
                    // the next visit, offline, must find the worker and the wasm in the service worker's cache
                    warmServiceWorker([new URL('./sqliteWorker.ts', import.meta.url).href])
                    return sql
                }
                worker.terminate()
            } catch {
                // a CSP without worker-src / wasm-unsafe-eval, an old browser: the IndexedDB fallback
            }
            console.warn('[Mateu] offline: no SQLite worker here — the offline copy goes to IndexedDB')
            return null
        })()
    }
    return sqlWorker
}

/** Hands files the page did not load through the service worker (the worker, its wasm) to it to cache. */
const warmServiceWorker = (urls: string[]): void => {
    try {
        const controller = navigator.serviceWorker?.controller
        const resources = performance.getEntriesByType?.('resource') ?? []
        const files = [...new Set([...urls, ...resources.map((r) => r.name).filter((n) => /\.(wasm|js|mjs)(\?|$)/.test(n))])]
        controller?.postMessage({ type: 'mateu-pwa-warm', files: files.map((url) => ({ url, initiator: 'script' })) })
    } catch {
        // no service worker: the page simply does not open offline
    }
}

/** The fallback's single-tab rule: one tab of the browser holds a fallback copy (webDatabases.ts). */
const claimFallback = (name: string): Promise<boolean> => {
    const locks = (navigator as Navigator & { locks?: LockManager }).locks
    if (!locks) return Promise.resolve(true)
    return new Promise((resolve) => {
        void locks.request(`mateu-offline-fallback:${name}`, { ifAvailable: true }, (lock) => {
            resolve(!!lock)
            // held for the life of the page
            return lock ? new Promise<void>(() => undefined) : undefined
        })
    })
}

/** The bytes of files written offline, in IndexedDB, sealed with their own keys. */
const idbFiles = (idb: IdbKv, scope: string): FileBytes => {
    const codec = keysFor(`files:${scope}`, idb).then((keys) => webCodec(keys))
    const b64 = (bytes: Uint8Array): string => {
        let s = ''
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
        return btoa(s)
    }
    return {
        write: async (id, bytes) => idb.set(`file:${scope}:${id}`, await (await codec).seal(b64(bytes))),
        read: async (id) => {
            const sealed = await idb.get<string>(`file:${scope}:${id}`)
            if (!sealed) throw new Error('missing file')
            const text = atob(await (await codec).open(sealed))
            return Uint8Array.from(text, (c) => c.charCodeAt(0))
        },
        remove: (id) => idb.delete(`file:${scope}:${id}`),
    }
}

/** The engine's upload port: a file written offline goes up like an online upload (fileUploader.ts). */
const filesPort = (files: FileBytes, baseUrl: string): OfflineFiles => ({
    async upload(localRef, ticket) {
        const ref = parseLocalFileRef(localRef)
        const id = safeFileId(ref?.id)
        if (!ref || !id) throw Object.assign(new Error('not a local file reference'), { fileRefusal: 'The file could not be uploaded.' })
        const bytes = await files.read(id)
        try {
            return await uploadFile(
                { baseUrl, headers: async (extra: Record<string, string> = {}, url?: string) => ({ ...extra, ...(url ? credentialHeadersFor(url) : {}) }) },
                { uploadUrl: ticket.uploadUrl, uploadTicket: ticket.ticket, uploadDirect: !!ticket.direct, multiple: false },
                { name: ref.name ?? id, contentType: ref.type, size: ref.size ?? bytes.length, body: new Blob([bytes as BlobPart], { type: ref.type || 'application/octet-stream' }) },
                xhrTransport,
            )
        } catch (e) {
            if (e instanceof UploadError && e.status > 0) throw Object.assign(e, { response: { status: e.status }, fileRefusal: e.message })
            // never reached the server: a network failure (waits for the connection), not a refusal
            if (e instanceof UploadError) throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })
            throw e
        }
    },
    async release(localRef) {
        const id = safeFileId(parseLocalFileRef(localRef)?.id)
        if (id) await files.remove(id).catch(() => undefined)
    },
})

/** The engine's classifier: axios errors as the page reads them; `{status}` errors made by the session too. */
const classify = (error: unknown): ClassifiedFailure => {
    const e = error as { status?: number, response?: unknown } | null
    const shaped = e && typeof e.status === 'number' && !e.response ? Object.assign(Object.create(e), { response: { status: e.status } }) : error
    return classifyRequestFailure(shaped, { online: connectivity.isOnline() }) as ClassifiedFailure
}

const channelOf = (name: string): OfflineChannel | null => {
    if (typeof BroadcastChannel === 'undefined') return null
    const channel = new BroadcastChannel(name)
    return {
        post: (message) => channel.postMessage(message),
        onMessage: (listener) => {
            const handler = (event: MessageEvent) => listener(event.data as OfflineChannelMessage)
            channel.addEventListener('message', handler)
            return () => channel.removeEventListener('message', handler)
        },
    }
}

const onPageTrigger = (listener: () => void): (() => void) => {
    const visible = () => { if (document.visibilityState === 'visible') listener() }
    window.addEventListener('online', listener)
    window.addEventListener('focus', listener)
    document.addEventListener('visibilitychange', visible)
    return () => {
        window.removeEventListener('online', listener)
        window.removeEventListener('focus', listener)
        document.removeEventListener('visibilitychange', visible)
    }
}

/** Opens a route of the app as the browser's back/forward would (the page's single router: mateu-ui). */
const openRoute = (baseUrl: string) => (route: string): void => {
    const path = `${underPublicBase(baseUrl).replace(/\/+$/, '')}/${route.replace(/^\/+/, '')}`
    history.pushState({}, '', path)
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }))
}

const sessions = new Map<string, { owner: string, answerer: OfflineAnswerer }>()

/**
 * Starts offline operation of the app at `baseUrl` (offlineHook.ts calls it). Null when nobody the
 * page can name is signed in (webOwner.ts) or the browser keeps nothing (no IndexedDB): the app then
 * works online only, exactly as before.
 */
export const startWebOffline = async (baseUrl: string, app: OfflineApp): Promise<OfflineAnswerer | null> => {
    const owner = currentOwner()
    if (!owner) return null
    const running = sessions.get(baseUrl)
    if (running?.owner === owner) return running.answerer
    const idb = idbKv()
    if (!idb) return null
    const uiId = `web:${underPublicBase(baseUrl) || '/'}`
    const meta = localMeta()
    const databases = createWebDatabases({ idb, meta, sql: sqlOf, claimFallback })
    const channel = channelOf(`mateu-offline:${uiId}:${digest(owner)}`)
    const leader = createLeader({ key: `mateu-offline-leader:${uiId}:${digest(owner)}`, storage: safeLocal(), tabId })
    const files = idbFiles(idb, `${uiId}:${digest(owner)}`)
    const session = new OfflineSession({
        uiId,
        owner,
        openStore: () => databases.storeFor(uiId, owner),
        closeStore: () => databases.close(uiId, owner),
        meta,
        call: (target, actionId, parameters, headers) => mateuApiClient.runAction(baseUrl, target.route, target.route || '_empty',
            actionId, 'mateu-offline', undefined, target.serverSideType ?? undefined, {}, parameters, document.createElement('span'),
            true, { quiet: true, headers }),
        sendAction: (action: QueuedAction, headers) => {
            const a = action as unknown as Record<string, unknown>
            return mateuApiClient.runAction(baseUrl, String(a['route'] ?? ''), String(a['consumedRoute'] ?? ''), String(a['actionId'] ?? ''),
                String(a['initiatorComponentId'] ?? 'ux_main'), a['appState'] as Record<string, unknown> | undefined,
                (a['serverSideType'] as string | undefined) ?? undefined, (a['componentState'] as Record<string, unknown>) ?? {},
                (a['parameters'] as Record<string, unknown>) ?? {}, document.createElement('span'), true, { quiet: true, headers })
        },
        currentOwner: async () => currentOwner(),
        online: () => connectivity.isOnline(),
        // the browser cannot tell Wi-Fi from cellular reliably; the Network Information API, where it
        // exists, says when the user asked to save data
        unmetered: async () => !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
        classify,
        locale: pageLocale,
        newId: createUuidV7({ random: secureRandom }),
        files,
        offlineFiles: filesPort(files, baseUrl),
        notify: (text, tone) => notify({ text, variant: tone === 'warning' ? 'warning' : tone, position: 'bottomEnd', duration: tone === 'error' ? 0 : 4000 }, document.body),
        maySync: () => leader.tick(),
        syncElsewhere: () => channel?.post({ type: 'sync' }),
    })
    if (!(await session.activate(app, false))) {
        leader.stop()
        return null
    }
    rememberOfflineApp(baseUrl, app)
    const controller = createWebOfflineController({
        session, leader, channel, connectivity, onPageTrigger, locale: pageLocale, openRoute: openRoute(baseUrl),
        appServerSideType: app.serverSideType,
        prefetch: (route) => mateuApiClient.runAction(baseUrl, route, '', '', 'mateu-offline-prefetch', undefined,
            app.serverSideType ?? undefined, {}, {}, document.createElement('span'), true, { quiet: true }),
    })
    mountSyncPanel()
    const answerer: OfflineAnswerer = {
        ...controller.answerer,
        // another person signed in on this page: this copy is not theirs (§8) — nothing answered here
        covers: (call) => currentOwner() === owner && controller.answerer.covers(call),
    }
    window.addEventListener('pagehide', () => leader.stop(), { once: true })
    sessions.set(baseUrl, { owner, answerer })
    return answerer
}

const safeLocal = (): Storage | null => {
    try {
        return globalThis.localStorage ?? null
    } catch {
        return null
    }
}

export type { UIIncrement }
