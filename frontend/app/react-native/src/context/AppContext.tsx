import React, { createContext, useContext, useRef } from 'react';
import { fetch as expoFetch } from 'expo/fetch';
import { MateuApiClient, setStreamingFetch } from '../api/MateuApiClient';

// LongTask progress is read as a stream: React Native's own fetch buffers the whole body.
setStreamingFetch(expoFetch as unknown as typeof fetch);
// OS-level notifications (App.osNotifications): expo-notifications, local only (core/osNotifications.ts)
import { setLocalNotifier } from '../core/osNotifications';
import { platformNotifier, platformPushTokens } from '../ui/localNotifications';
import { setPushTokenSource } from '../core/remotePush';
import { remotePushEnabled } from '../core/pushConfig';
import Constants from 'expo-constants';
setLocalNotifier(platformNotifier());
// saved listing views and column choices survive a restart: the device's app storage (per UI)
import { setListingPrefsStorage } from '../renderer/persistedScopes';
import { metaStore } from '../hub/storage';
setListingPrefsStorage(metaStore);
// …and REMOTE push, for a UI whose server sends pushes (core/remotePush.ts) — only in a build set
// up for it, i.e. somebody's own fixed app (core/pushConfig.ts): the hub never asks for a token
if (remotePushEnabled(Constants.expoConfig?.extra)) setPushTokenSource(platformPushTokens());
import { MateuSession } from '../core/MateuSession';
import { randomUuid } from '../core/sessionId';
import type { TokenProvider } from '../core/auth';
import type { StaticBundle } from '../core/staticBundle';
import type { ScreenSnapshots } from '../core/screenSnapshots';
import type { OfflineQueue } from '../core/offlineQueue';
import type { ServerActivity } from '../core/serverActivity';
import { syncOfflineSessionInBackground } from '../offline/backgroundSync';
import { createOfflineSession, type OfflineBinding } from '../offline/offlineWiring';

export interface MateuConfig {
  baseUrl: string;
  sessionId?: string;
  appState?: Record<string, unknown>;
  /** Hub UI sessions: this UI's own token provider (null = an open UI). Absent = the global one. */
  auth?: TokenProvider | null;
  /** Called once with the session, before the first render (hub hooks). */
  onSession?: (session: MateuSession) => void;
  /** The base URL serves a static bundle (no Mateu server): the app runs from it. */
  bundle?: StaticBundle | null;
  /** The last screens of this UI, shown at once on the next open (only for a UI without sign-in). */
  snapshots?: ScreenSnapshots | null;
  /** The offline send queue of this UI (`@Action(offline = QUEUE)`, core/offlineQueue.ts). */
  outbox?: OfflineQueue | null;
  /** This UI's "waiting for the server" counter, when the host already counted on it (the hub
   *  opening the UI: its manifest, its bundle). Absent: the session's own. */
  activity?: ServerActivity;
  /** Offline operation (src/offline): whose database this UI uses. Absent / no owner: none. */
  offline?: OfflineBinding | null;
}

/** Each offline session's remover from the background sync (src/offline/backgroundSync.ts). */
const backgroundSyncOf = new WeakMap<object, () => void>();

/**
 * The offline session of `binding` on `session` (an earlier activation resumes at once). While it is
 * bound it also syncs on its own when the OS wakes the app in the background (best effort; the OS
 * decides when).
 */
function bindOffline(session: MateuSession, binding: OfflineBinding | null | undefined): void {
  const current = session.offline;
  if (current && binding?.owner === current.owner) return;
  if (current) {
    backgroundSyncOf.get(current)?.();
    void current.close();
  }
  const next = binding ? createOfflineSession(session, binding) : null;
  session.offline = next;
  if (next) {
    next.ready = next.resume().catch(() => false);
    backgroundSyncOf.set(next, syncOfflineSessionInBackground(next));
  }
}

interface AppContextValue {
  session: MateuSession;
  /** Convenience accessors (context selectors, root loading). */
  api: MateuApiClient;
  appState: Record<string, unknown>;
}

const AppCtx = createContext<AppContextValue | null>(null);

/** The context when drawn inside a MateuAppProvider, else null (a hub bar above its UI). */
export function useOptionalAppContext(): AppContextValue | null {
  return useContext(AppCtx);
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error('useAppContext must be used inside MateuAppProvider');
  return ctx;
}

interface Props {
  config: MateuConfig;
  children: React.ReactNode;
}

export function MateuAppProvider({ config, children }: Props) {
  const ref = useRef<MateuSession | null>(null);
  if (!ref.current) {
    ref.current = new MateuSession(config.baseUrl, config.sessionId ?? randomUuid(), config.appState ?? {}, config.auth);
    if (config.activity) ref.current.adoptActivity(config.activity);
    if (config.bundle) ref.current.openStaticBundle(config.bundle);
    if (config.snapshots) ref.current.snapshots = config.snapshots;
    if (config.outbox) ref.current.outbox = config.outbox;
    if (config.offline) bindOffline(ref.current, config.offline);
    config.onSession?.(ref.current);
  }
  const session = ref.current;
  // the queue follows who is signed in: somebody signing in where nobody was (a lazy sign-in a 401
  // opened) gets their queue on the SAME session — the screen stays where it is
  // (core/outboxOwner.ts `sameSessionFor`; a different PERSON gets a new session instead)
  if (config.outbox !== undefined && session.outbox !== config.outbox) session.outbox = config.outbox;
  if (config.offline !== undefined) bindOffline(session, config.offline);

  const value: AppContextValue = {
    session,
    api: session.api,
    appState: session.appState,
  };

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

/**
 * The same context for ANOTHER session (an embedded app's own: a micro frontend served by another
 * backend), so the app-level pieces it draws — context selectors, the inbox — talk to that app.
 */
export function SessionContextProvider({ session, children }: { session: MateuSession; children: React.ReactNode }) {
  const value = React.useMemo<AppContextValue>(() => ({ session, api: session.api, appState: session.appState }), [session]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
