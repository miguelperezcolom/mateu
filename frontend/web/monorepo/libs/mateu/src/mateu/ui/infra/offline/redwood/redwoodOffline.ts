/**
 * Offline operation on the Redwood (Oracle Visual Builder) renderer — offline-sync.md §10.1. Redwood
 * shares no client code with the other web renderers (its transport is the bridge's own, poc/
 * transport.mjs), so this is the web's offline machinery — the phone's OfflineSession, unchanged, over
 * the browser's parts (SQLite in WebAssembly on OPFS, the IndexedDB fallback, WebCrypto at rest, the
 * owner of the copy, the leader tab, the files of offline records) and the web's controller (the sync
 * triggers, the answerer, the offline line) — built as ONE module of its own
 * (`vite.redwood-offline.config.ts` → the VB app's `resources/offline/mateu-offline.js`), loaded by the
 * bridge (poc/offline.mjs) the first time an app says it has offline data.
 *
 * Everything that is Redwood's comes in through the ports: its Mateu calls (with its credentials), its
 * notices, its connectivity, its language and its router. The copy is the SAME the Vaadin and React
 * renderers open for this UI (one database per origin + UI + owner): switching renderers keeps it.
 */
import { createUuidV7, parseLocalFileRef, type ClassifiedFailure, type OfflineFiles, type QueuedAction } from '../engine.ts'
import { safeFileId, type FileBytes } from '../localFiles.ts'
import { secureRandom } from '../web/webCrypto.ts'
import { onPageTrigger, webOfflineParts } from '../web/webOfflinePlatform.ts'
import { ANONYMOUS_OWNER, webOwnerOf, type WebIdentity } from '../web/webOwner.ts'
import { OfflineSession } from '../offlineSession.ts'
import { offlineTexts } from '../offlineTexts.ts'
import { createWebOfflineController } from '../web/webOfflineController.ts'
import type { OfflineAnswerer } from '../web/offlineCall.ts'
import { offlineBannerText, onOfflineBannerText } from '../web/offlineBannerText.ts'
import { openSyncPanel } from '../web/offlineUi.ts'
import '../web/mateu-sync-indicator.ts'
import { mountSyncPanel } from '../web/mateu-sync-panel.ts'
import { setAsideAnonymous } from './unknownAuthor.ts'

type Json = Record<string, unknown>

/** The app at a base url that said it works offline (rememberedApps.ts' shape). */
export interface RedwoodOfflineApp {
    route: string
    serverSideType: string | null
}

/** What the Redwood bridge hands the machinery. */
export interface RedwoodOfflinePorts {
    /** one Mateu call of the app (the body of /mateu/v3/sync/{route}), with these extra headers; the answer */
    call(body: Json, headers: Record<string, string>, stillTheirs?: () => boolean): Promise<unknown>
    /** who the requests go out as NOW (poc/offlineIdentity.mjs): asked at every use, never kept here */
    identity(): WebIdentity & { someone: boolean }
    /** the bridge's classifier (resilience.mjs classifyRequestFailure) */
    classify(error: unknown): ClassifiedFailure
    connectivity: { isOnline(): boolean, subscribe(listener: (online: boolean) => void): () => void }
    locale(): string | undefined
    /** `stays`: said once a screen shows its content, and kept until it is closed */
    notify(text: string, tone: 'info' | 'warning' | 'error', stays?: boolean): void
    /** opens a route of the app as the menu would (the Sync panel's Edit of a refused change) */
    openRoute(route: string): void
    /** uploads a file kept offline (fileUploads.mjs); absent: file fields are not kept offline */
    upload?(target: { uploadUrl: string, uploadTicket: string, uploadDirect: boolean, maxBytes?: number }, file: Blob, name: string): Promise<string>
}

/** The files port: a file written offline goes up through the bridge's own uploader. */
const filesPort = (files: FileBytes, ports: RedwoodOfflinePorts): OfflineFiles | undefined => ports.upload ? ({
    async upload(localRef, ticket) {
        const ref = parseLocalFileRef(localRef)
        const id = safeFileId(ref?.id)
        if (!ref || !id) throw Object.assign(new Error('not a local file reference'), { fileRefusal: 'The file could not be uploaded.' })
        const bytes = await files.read(id)
        return ports.upload!({ uploadUrl: ticket.uploadUrl, uploadTicket: ticket.ticket, uploadDirect: !!ticket.direct, maxBytes: ticket.maxBytes },
            new Blob([bytes as BlobPart], { type: ref.type || 'application/octet-stream' }), ref.name ?? id)
    },
    async release(localRef) {
        const id = safeFileId(parseLocalFileRef(localRef)?.id)
        if (id) await files.remove(id).catch(() => undefined)
    },
}) : undefined

/** What the bridge asks before using an answerer: whose copy it is, for whoever is signed in now. */
export type RedwoodOfflineAnswerer = OfflineAnswerer & { belongsTo(): 'them' | 'nobody-known' | 'somebody-else' }

const sessions = new Map<string, { owner: string, answerer: RedwoodOfflineAnswerer, stop(): Promise<void> }>()

const uiIdOf = (baseUrl: string): string => `web:${baseUrl || '/'}`

const setAside = new Map<string, Promise<number>>()

/** How many changes are kept with nobody's name for this app (unknownAuthor.ts); said once a page. */
function unsentOfNobody(baseUrl: string, ports: RedwoodOfflinePorts): Promise<number> {
    let counting = setAside.get(baseUrl)
    if (!counting) {
        counting = (async () => {
            const parts = webOfflineParts(uiIdOf(baseUrl), ANONYMOUS_OWNER)
            const n = parts ? await setAsideAnonymous(parts.databases, uiIdOf(baseUrl)) : 0
            if (n) ports.notify(offlineTexts(ports.locale()).unsentOfNobody(n), 'warning', true)
            return n
        })().catch((e: unknown) => {
            console.warn('[Mateu] offline: what an earlier version kept could not be read', (e as Error)?.name ?? '')
            return 0
        })
        setAside.set(baseUrl, counting)
    }
    return counting
}

/**
 * Starts offline operation of the app at `baseUrl`. Null when nobody the page can name is signed in or
 * the browser keeps nothing: the app then works online only, as before.
 */
export async function startRedwoodOffline(baseUrl: string, app: RedwoodOfflineApp, ports: RedwoodOfflinePorts): Promise<RedwoodOfflineAnswerer | null> {
    const ownerNow = () => webOwnerOf(ports.identity())
    const owner = ownerNow()
    if (!owner) {
        // somebody the page cannot name: no copy for them, but what is kept with nobody's name is said
        if (ports.identity().someone) await unsentOfNobody(baseUrl, ports)
        return null
    }
    const running = sessions.get(baseUrl)
    if (running?.owner === owner) return running.answerer
    if (running) {
        // another person: the first one's copy is closed, with its changes, until they are back
        sessions.delete(baseUrl)
        await running.stop()
    }
    // the same copy the Vaadin and React renderers open for this UI
    const uiId = uiIdOf(baseUrl)
    const parts = webOfflineParts(uiId, owner)
    if (!parts) return null
    const { meta, databases, channel, leader, files } = parts
    // asked again before every send: a sign-in in the middle of one may be somebody else's
    const stillTheirs = () => ownerNow() === owner
    const session = new OfflineSession({
        uiId,
        owner,
        openStore: () => databases.storeFor(uiId, owner),
        closeStore: () => databases.close(uiId, owner),
        meta,
        call: (target, actionId, parameters, headers) => ports.call({
            route: target.route, consumedRoute: target.route || '_empty', actionId, serverSideType: target.serverSideType ?? undefined,
            initiatorComponentId: 'mateu-offline', componentState: {}, parameters,
        }, headers, stillTheirs),
        sendAction: (action: QueuedAction, headers) => {
            const a = action as unknown as Json
            return ports.call({
                route: String(a['route'] ?? ''), consumedRoute: String(a['consumedRoute'] ?? ''), actionId: String(a['actionId'] ?? ''),
                serverSideType: (a['serverSideType'] as string | undefined) ?? undefined, initiatorComponentId: String(a['initiatorComponentId'] ?? 'ux_main'),
                componentState: (a['componentState'] as Json) ?? {}, appState: (a['appState'] as Json) ?? {}, parameters: (a['parameters'] as Json) ?? {},
            }, headers, stillTheirs)
        },
        currentOwner: async () => ownerNow(),
        online: () => ports.connectivity.isOnline(),
        unmetered: async () => !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
        classify: (e) => ports.classify(e),
        locale: () => ports.locale(),
        newId: createUuidV7({ random: secureRandom }),
        files: ports.upload ? files : undefined,
        offlineFiles: filesPort(files, ports),
        notify: (text, tone) => ports.notify(text, tone),
        maySync: () => leader.tick(),
        syncElsewhere: () => channel?.post({ type: 'sync' }),
    })
    if (!(await session.activate(app, false))) {
        leader.stop()
        return null
    }
    const unsent = owner === ANONYMOUS_OWNER ? 0 : await unsentOfNobody(baseUrl, ports)
    const controller = createWebOfflineController({
        session, leader, channel, connectivity: ports.connectivity, onPageTrigger, locale: () => ports.locale(),
        openRoute: (route) => ports.openRoute(route), appServerSideType: app.serverSideType,
    })
    controller.ui.notice = () => (unsent ? offlineTexts(ports.locale()).unsentOfNobody(unsent) : null)
    mountSyncPanel()
    const answerer: RedwoodOfflineAnswerer = {
        ...controller.answerer,
        // another person signed in on this page: this copy is not theirs (§8) — nothing answered here
        covers: (call) => stillTheirs() && controller.answerer.covers(call),
        answer: async (call) => (stillTheirs() ? controller.answerer.answer(call) : null),
        // an answer that arrived for somebody else is not kept in this copy
        observe: async (call, increment) => (stillTheirs() ? controller.answerer.observe(call, increment) : increment),
        belongsTo: () => {
            const now = ownerNow()
            return now === owner ? 'them' : now ? 'somebody-else' : 'nobody-known'
        },
    }
    window.addEventListener('pagehide', () => leader.stop(), { once: true })
    sessions.set(baseUrl, {
        owner, answerer,
        stop: async () => {
            controller.stop()
            await session.close()
        },
    })
    return answerer
}

/** The offline line's words while there is no connection ("Offline — data from 2 h ago"), and their changes. */
export { offlineBannerText, onOfflineBannerText, openSyncPanel }

/**
 * The bridge loads this file with a `<script type="module">` (poc/offline.mjs `loadOfflineModule`: the
 * VB build's optimizer cannot parse a dynamic `import()`), so it also hands itself over on `window`.
 */
const self = { startRedwoodOffline, offlineBannerText, onOfflineBannerText, openSyncPanel }
;(globalThis as unknown as { __mateuRedwoodOffline?: typeof self }).__mateuRedwoodOffline = self
