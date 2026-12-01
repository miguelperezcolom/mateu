import type { MateuSession } from '@rn/core/MateuSession'
import { connectivity } from '@rn/core/connectivity'
import { classifyFailure, HttpStatusError } from '@rn/core/requestPolicy'
import { uiLocale } from '@rn/core/money'
import { xhrTransport } from '@rn/core/fileUploader'
import { createFilesPort } from '@rn/offline/localFiles'
import { underPublicBase } from '@infra/http/publicBase.ts'
import { OfflineSession } from '@infra/offline/offlineSession.ts'
import { createUuidV7, type ClassifiedFailure, type QueuedAction } from '@infra/offline/engine.ts'
import { secureRandom } from '@infra/offline/web/webCrypto.ts'
import { currentWebOwner, onPageTrigger, warmServiceWorker, webOfflineParts } from '@infra/offline/web/webOfflinePlatform.ts'
import { createWebOfflineController } from '@infra/offline/web/webOfflineController.ts'
import { rememberOfflineApp, type OfflineApp } from '@infra/offline/web/rememberedApps.ts'
import type { BootAnswerer } from './offlineBoot'

type Json = Record<string, unknown>

/**
 * The LAZY half of offline operation on the React renderers (offlineBoot.ts starts it): the phone's
 * OfflineSession — unchanged — over the browser's parts (libs/mateu offline/web: SQLite in
 * WebAssembly on OPFS in a worker, the IndexedDB fallback, WebCrypto at rest, the owner of the copy,
 * the files of offline records in IndexedDB), its Mateu calls through the session's own React Native
 * client (its credentials, never a sign-in prompt, not counted as "waiting for the server"), and the
 * web's controller for what a page needs beyond the phone: the sync triggers (the connection back,
 * the tab shown again or focused), the LEADER tab (only one tab of the browser syncs; the others ask
 * it, and every tab re-reads the shared database when one changed it) and the app shell kept for a
 * page opened offline at a route never opened online.
 *
 * Set on `session.offline`, the React Native core does the rest: MateuViewController.viaOffline
 * answers covered requests on the device, restFetch's interceptor answers YAML pages' REST sources,
 * search answers mark the rows changed here.
 *
 * Covered end to end by e2e/web-offline-probe.mjs (RENDERER=primer|ui5|slds).
 */

/** The engine's classifier: the RN client throws `{response: {status}}` / HttpStatusError errors. */
const classify = (error: unknown): ClassifiedFailure => {
  const status = (error as { response?: { status?: number }; status?: number } | null)?.response?.status ?? (error as { status?: number } | null)?.status
  const e = typeof status === 'number' && !(error instanceof HttpStatusError) ? new HttpStatusError(status, (error as Error)?.message ?? '') : error
  return classifyFailure(e, connectivity.isOnline) as ClassifiedFailure
}

export async function bindWebOffline(session: MateuSession, app: OfflineApp | null): Promise<BootAnswerer | null> {
  const owner = currentWebOwner()
  if (!owner || session.api.local) return null
  const baseUrl = session.api.baseUrl
  // the same copy the Vaadin renderer opens for this UI (one database per origin + UI + owner)
  const uiId = `web:${underPublicBase(baseUrl) || '/'}`
  const parts = webOfflineParts(uiId, owner)
  if (!parts) return null
  const { meta, databases, channel, leader, files } = parts
  const offline = new OfflineSession({
    uiId,
    owner,
    openStore: () => databases.storeFor(uiId, owner),
    closeStore: () => databases.close(uiId, owner),
    meta,
    call: (target, actionId, parameters, headers) => session.api.runAction({
      route: target.route,
      consumedRoute: target.route || '_empty',
      actionId,
      serverSideType: target.serverSideType,
      initiatorComponentId: 'mateu-offline',
      componentState: {},
      appState: session.appState,
      parameters,
      idempotencyKey: headers['Idempotency-Key'],
      silentReauth: true,
      background: true,
    }),
    sendAction: (action: QueuedAction, headers) => {
      const a = action as unknown as Json
      return session.api.runAction({
        route: String(a['route'] ?? ''),
        consumedRoute: String(a['consumedRoute'] ?? ''),
        actionId: String(a['actionId'] ?? ''),
        serverSideType: (a['serverSideType'] as string | null | undefined) ?? null,
        initiatorComponentId: String(a['initiatorComponentId'] ?? 'ux_main'),
        componentState: (a['componentState'] as Json) ?? {},
        appState: (a['appState'] as Json) ?? session.appState,
        parameters: (a['parameters'] as Json) ?? {},
        embeddedChrome: a['embeddedChrome'] as string | undefined,
        timeoutMillis: a['timeoutMillis'] as number | undefined,
        idempotencyKey: headers['Idempotency-Key'],
        silentReauth: true,
        background: true,
      })
    },
    currentOwner: async () => currentWebOwner(),
    online: () => connectivity.isOnline,
    // the browser cannot tell Wi-Fi from cellular reliably; the Network Information API, where it
    // exists, says when the user asked to save data
    unmetered: async () => !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
    classify,
    locale: uiLocale,
    newId: createUuidV7({ random: secureRandom }),
    files,
    offlineFiles: createFilesPort(files, session.api, xhrTransport),
    notify: (text, tone) => session.notify(null, text, tone),
    maySync: () => leader.tick(),
    syncElsewhere: () => channel?.post({ type: 'sync' }),
  })
  const activated = app ? await offline.activate(app, false) : await offline.resume()
  if (!activated) {
    leader.stop()
    return null
  }
  if (app) rememberOfflineApp(baseUrl, app)
  session.offline = offline
  const controller = createWebOfflineController({
    session: offline,
    leader,
    channel,
    connectivity: { isOnline: () => connectivity.isOnline, subscribe: (l) => connectivity.subscribe(l) },
    onPageTrigger,
    locale: () => uiLocale(),
  })
  window.addEventListener('pagehide', () => leader.stop(), { once: true })
  void warmRendererAssets()
  // the boot load: the shell kept per route (and the last one, aimed at a route never opened online)
  const request = (r: Json) => ({
    route: String(r['route'] ?? ''), consumedRoute: String(r['consumedRoute'] ?? ''), actionId: String(r['actionId'] ?? ''),
    serverSideType: (r['serverSideType'] as string | null) ?? null, initiatorComponentId: String(r['initiatorComponentId'] ?? 'ux_main'),
    componentState: (r['componentState'] as Json) ?? {}, parameters: (r['parameters'] as Json) ?? {},
  })
  return {
    observe: (r, increment) => controller.answerer.observe(request(r), increment as never),
    answer: (r) => (currentWebOwner() === owner ? controller.answerer.answer(request(r)) : Promise.resolve(null)),
  }
}

/**
 * Every file of the renderer into the service worker's cache (the page, its chunks, SQLite's worker
 * and wasm): a screen opened offline may need a chunk this visit never loaded (a date picker, a
 * select). The list is written next to the entry script at packaging time
 * (`assets/mateu-<name>-assets.json`, react-renderer/scripts/package-renderer.mjs); none (the dev
 * server) = only what the page loaded.
 */
async function warmRendererAssets(): Promise<void> {
  const entry = [...document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')]
    .map((s) => s.src).find((src) => /\/assets\/mateu-[a-z0-9]+\.js(\?|$)/.test(src))
  let urls: string[] = []
  if (entry) {
    try {
      const list = new URL(entry.replace(/\.js(\?.*)?$/, '-assets.json'))
      const res = await fetch(list.href, { credentials: 'same-origin' })
      const files = res.ok ? await res.json() as unknown : []
      if (Array.isArray(files)) urls = files.filter((f): f is string => typeof f === 'string' && /^[\w.-]+$/.test(f)).map((f) => new URL(f, list).href)
    } catch {
      // no list (a dev server): what the page loaded is still handed over
    }
  }
  const warm = () => warmServiceWorker(urls)
  if (navigator.serviceWorker?.controller) warm()
  else navigator.serviceWorker?.addEventListener('controllerchange', warm, { once: true })
}
