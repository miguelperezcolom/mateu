/**
 * The browser half of offline operation that does not depend on a renderer (offline-sync.md §10.1):
 * who owns the copy, the SQLite worker (with the IndexedDB fallback's single-tab lock), the bytes of
 * files written offline, the cross-tab channel, the page's own sync triggers, the service worker
 * warm-up. The Vaadin renderer (webOffline.ts) and the React renderers (frontend/web/react-renderer
 * offline/) plug their own Mateu client in over these. Only ever imported from a LAZY chunk.
 */
import { getAuthToken } from '@infra/http/authToken.ts'
import { readAuthSession } from '@infra/auth/authSession.ts'
import { digest } from '../digest.ts'
import type { FileBytes } from '../localFiles.ts'
import type { KeyValueStore } from '../digest.ts'
import { idbKv, type IdbKv } from './idbKv.ts'
import { keysFor, webCodec } from './webCrypto.ts'
import { createWebDatabases, localMeta } from './webDatabases.ts'
import { WorkerSql } from './workerSql.ts'
import { webOwnerOf } from './webOwner.ts'
import { createLeader, type Leader } from './leader.ts'
import type { OfflineChannel, OfflineChannelMessage } from './webOfflineController.ts'

/** This tab's id among the tabs of the origin (crypto, not Math.random: Sonar S2245). */
export const tabId = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
// getRandomValues, not randomUUID: it also exists on a plain-http page, where this module may still load

/** Who the page acts as now (webOwner.ts). */
export const currentWebOwner = (): string | null => {
    const session = readAuthSession()
    return webOwnerOf({ idToken: session?.idToken, accessToken: getAuthToken(), issuer: session?.issuer, signedIn: !!session })
}

/** The SQL worker, started once per page; null when the browser cannot hold its databases. */
let sqlWorker: Promise<WorkerSql | null> | null = null
export const sqlOf = (): Promise<WorkerSql | null> => {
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
export const warmServiceWorker = (urls: string[]): void => {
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
export const claimFallback = (name: string): Promise<boolean> => {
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
export const idbFiles = (idb: IdbKv, scope: string): FileBytes => {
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

export const channelOf = (name: string): OfflineChannel | null => {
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

export const onPageTrigger = (listener: () => void): (() => void) => {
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

export const safeLocal = (): Storage | null => {
    try {
        return globalThis.localStorage ?? null
    } catch {
        return null
    }
}

/** What one UI's offline copy needs of the browser, for one owner (the renderer adds its Mateu client). */
export interface WebOfflineParts {
    uiId: string
    idb: IdbKv
    meta: KeyValueStore
    databases: ReturnType<typeof createWebDatabases>
    channel: OfflineChannel | null
    leader: Leader
    files: FileBytes
}

/** The browser's parts of the copy of `uiId` for `owner`; null when the browser keeps nothing (no IndexedDB). */
export const webOfflineParts = (uiId: string, owner: string): WebOfflineParts | null => {
    const idb = idbKv()
    if (!idb) return null
    const meta = localMeta()
    return {
        uiId,
        idb,
        meta,
        databases: createWebDatabases({ idb, meta, sql: sqlOf, claimFallback }),
        channel: channelOf(`mateu-offline:${uiId}:${digest(owner)}`),
        leader: createLeader({ key: `mateu-offline-leader:${uiId}:${digest(owner)}`, storage: safeLocal(), tabId }),
        files: idbFiles(idb, `${uiId}:${digest(owner)}`),
    }
}
