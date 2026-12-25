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
import { credentialHeadersFor } from '@infra/http/credentialScope.ts'
import { underPublicBase } from '@infra/http/publicBase.ts'
import { notify } from '@application/Notifier.ts'
import { uploadFile, UploadError, xhrTransport } from '@infra/ui/fileUploader.ts'
import type UIIncrement from '@mateu/shared/apiClients/dtos/UIIncrement'
import { OfflineSession } from '../offlineSession.ts'
import { createUuidV7, parseLocalFileRef, type ClassifiedFailure, type OfflineFiles, type QueuedAction } from '../engine.ts'
import { safeFileId, type FileBytes } from '../localFiles.ts'
import { secureRandom } from './webCrypto.ts'
import { currentWebOwner as currentOwner, onPageTrigger, webOfflineParts } from './webOfflinePlatform.ts'
import { createWebOfflineController } from './webOfflineController.ts'
import { rememberOfflineApp, type OfflineAnswerer, type OfflineApp } from './offlineHook.ts'
import { pageLocale } from './offlineUi.ts'
import './mateu-sync-indicator.ts'
import { mountSyncPanel } from './mateu-sync-panel.ts'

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
    const uiId = `web:${underPublicBase(baseUrl) || '/'}`
    const parts = webOfflineParts(uiId, owner)
    if (!parts) return null
    const { meta, databases, channel, leader, files } = parts
    // asked again before every send: a sign-in in the middle of one may be somebody else's
    const stillTheirs = () => currentOwner() === owner
    const session = new OfflineSession({
        uiId,
        owner,
        openStore: () => databases.storeFor(uiId, owner),
        closeStore: () => databases.close(uiId, owner),
        meta,
        call: (target, actionId, parameters, headers) => mateuApiClient.runAction(baseUrl, target.route, target.route || '_empty',
            actionId, 'mateu-offline', undefined, target.serverSideType ?? undefined, {}, parameters, document.createElement('span'),
            true, { quiet: true, headers, stillTheirs }),
        sendAction: (action: QueuedAction, headers) => {
            const a = action as unknown as Record<string, unknown>
            return mateuApiClient.runAction(baseUrl, String(a['route'] ?? ''), String(a['consumedRoute'] ?? ''), String(a['actionId'] ?? ''),
                String(a['initiatorComponentId'] ?? 'ux_main'), a['appState'] as Record<string, unknown> | undefined,
                (a['serverSideType'] as string | undefined) ?? undefined, (a['componentState'] as Record<string, unknown>) ?? {},
                (a['parameters'] as Record<string, unknown>) ?? {}, document.createElement('span'), true, { quiet: true, headers, stillTheirs })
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

export type { UIIncrement }
