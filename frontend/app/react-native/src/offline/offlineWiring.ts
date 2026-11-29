/**
 * Plugs an OfflineSession into a MateuSession: its app-level `_offline-*` calls and queued requests
 * go through the session's own client (its credentials, never a sign-in browser — `silentReauth` —,
 * not counted as "waiting for the server"), its database is the owner's (platformDb), its texts
 * follow the UI's locale. A static bundle (no server) never works offline this way.
 */
import { connectivity } from '../core/connectivity.ts';
import { classifyFailure, HttpStatusError } from '../core/requestPolicy.ts';
import { uiLocale } from '../core/money.ts';
import { metaStore, secretStore } from '../hub/storage.ts';
import { OfflineQueue } from '../core/offlineQueue.ts';
import type { MateuSession } from '../core/MateuSession.ts';
import { OfflineSession } from './offlineSession.ts';
import { createUuidV7 } from '../shared/offlineEngine.ts';
import { secureRandomBytes } from '../core/secureRandom.ts';
import { isUnmetered, offlineDatabases } from './platformDb';
import { offlineFiles } from './fileBytes';
import { createFilesPort } from './localFiles.ts';
import { xhrTransport } from '../core/fileUploader.ts';

export interface OfflineBinding {
  /** the UI's id (hub entry id, or `singleUiQueueId(baseUrl)` for a one-UI build) */
  uiId: string;
  /** who is signed in (null: nobody known → no offline) */
  owner: string | null;
  currentOwner: () => Promise<string | null>;
  /** the keychain queue to move into the log (the same one the session would otherwise drain) */
  legacyQueueStore?: boolean;
}

/** The engine's classifier port: the wire transport throws `{response: {status}}` errors. */
export function classifyForEngine(error: unknown) {
  const status = (error as { response?: { status?: number }; status?: number } | null)?.response?.status ?? (error as { status?: number } | null)?.status;
  const e = typeof status === 'number' && !(error instanceof HttpStatusError) ? new HttpStatusError(status, (error as Error)?.message ?? '') : error;
  return classifyFailure(e, connectivity.isOnline);
}

export function createOfflineSession(session: MateuSession, binding: OfflineBinding): OfflineSession | null {
  if (!binding.owner || session.api.local) return null;
  const owner = binding.owner;
  const offline = new OfflineSession({
    uiId: binding.uiId,
    owner,
    openStore: () => offlineDatabases.storeFor(binding.uiId, owner),
    closeStore: () => offlineDatabases.close(binding.uiId, owner),
    meta: metaStore,
    call: (app, actionId, parameters, headers) => session.api.runAction({
      route: app.route,
      consumedRoute: app.route || '_empty',
      actionId,
      serverSideType: app.serverSideType,
      initiatorComponentId: 'mateu-offline',
      componentState: {},
      appState: session.appState,
      parameters,
      idempotencyKey: headers['Idempotency-Key'],
      silentReauth: true,
      background: true,
    }),
    sendAction: (action, headers) => {
      const a = action as unknown as Record<string, unknown>;
      return session.api.runAction({
        route: String(a['route'] ?? ''),
        consumedRoute: String(a['consumedRoute'] ?? ''),
        actionId: String(a['actionId'] ?? ''),
        serverSideType: (a['serverSideType'] as string | null | undefined) ?? null,
        initiatorComponentId: String(a['initiatorComponentId'] ?? 'ux_main'),
        componentState: (a['componentState'] as Record<string, unknown>) ?? {},
        appState: (a['appState'] as Record<string, unknown>) ?? session.appState,
        parameters: (a['parameters'] as Record<string, unknown>) ?? {},
        embeddedChrome: a['embeddedChrome'] as string | undefined,
        timeoutMillis: a['timeoutMillis'] as number | undefined,
        idempotencyKey: headers['Idempotency-Key'],
        silentReauth: true,
        background: true,
      });
    },
    currentOwner: binding.currentOwner,
    online: () => connectivity.isOnline,
    unmetered: isUnmetered,
    classify: classifyForEngine,
    locale: uiLocale,
    legacyQueue: () => new OfflineQueue(secretStore, binding.uiId, owner),
    // record keys + change ids: UUID v7 from the secure source (expo-crypto on Hermes, App.tsx)
    newId: createUuidV7({ random: (b) => secureRandomBytes(b) }),
    files: offlineFiles,
    offlineFiles: offlineFiles ? createFilesPort(offlineFiles, session.api, xhrTransport) : undefined,
    notify: (text, tone) => session.notify(null, text, tone),
  });
  return offline;
}

/**
 * The UI's boot load (the app shell) through its offline session: the server first; its answer
 * activates offline operation when the app has offline data and is kept for later; when the server
 * cannot be reached, the shell kept on the device answers.
 */
export async function bootLoadThroughOffline(session: MateuSession, route: string, appState: Record<string, unknown>): Promise<unknown> {
  const offline = session.offline;
  if (!offline || session.api.local) return session.api.initialLoad(route, appState);
  await offline.ready;
  const request = { route: route ?? '', consumedRoute: '_empty', actionId: '', serverSideType: null, initiatorComponentId: 'ux_main', componentState: {}, parameters: {} };
  try {
    return await offline.observe(request, await session.api.initialLoad(route, appState));
  } catch (e) {
    const kind = classifyFailure(e, connectivity.isOnline).kind;
    if (kind === 'offline' || kind === 'timeout') {
      const local = await offline.answer(request);
      if (local) return local;
    }
    throw e;
  }
}
