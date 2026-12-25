/**
 * Offline operation of ONE UI for ONE owner (offline-sync.md §5, §7, §8; protocol.md §5): the
 * device side of the shared engine. Pure over ports (offlineWiring.ts plugs the session, SQLite and
 * the platform in), so the node tests drive it exactly as the app does.
 *
 *  - ACTIVATION: dormant until the app says it has offline data (`AppDto.offline`) — remembered in
 *    plain metadata, so the next open (offline too) starts at once. A UI with no offline datasets
 *    never opens a database and keeps today's send queue unchanged.
 *  - SYNC (connectivity back, foreground, UI open, "Sync now", a timer after a failure): the
 *    manifest (datasets no longer listed are wiped — revocation, §8), the packs of the manifest's
 *    screens, then the engine run (push the log in order, then pull). Preload: `wifiOnly` waits for an
 *    unmetered network, `onDemand` for the first online open of one of its screens.
 *  - LOCAL ANSWERS: for a route the manifest lists, a request that cannot reach the server is answered
 *    here — the loads, search, open / new / edit / cancel, save / create / delete, lookups — exactly in
 *    the shape the server answers (the crud's `_route` flips and history pushes); any other action
 *    on such a screen answers "Needs a connection" (an `offline: "queue"` action goes to the log).
 *    Online, the server is always asked first.
 *  - OWNER: every request the sync makes re-checks who is signed in; another person → it stops
 *    (signInNeeded). The database is the owner's (databases.ts): a sign-out closes it, locked.
 *  - MIGRATION: today's keychain send queue moves into the log once (§5.2), keeping its keys; a
 *    queue that cannot be read (damaged) is NEVER emptied — left where it is for the user to see.
 */
import { trimSlashes } from './localAnswers.ts';
import { versionFieldKey } from './syncEngine.ts';
import {
  answerLoad, answerLookupSearch, lookupKeysOf, lookupLabelOf, recordTitleOf, withLookupData, answerSearch, answersOffline, appendAction, changeForCreate, changeForSave,
  changesForDelete, conflictRecordMerge, createSyncEngine, createWireTransport, discardEntry, discardRecord,
  lastSyncedAtKey, logCounts, lookupFieldOfAction, lookupOf, offlineRouteOf, preloadSkip, recordLocalChange,
  requestDataset, requestedKey, resolveFromMerge, createOfflineRestInterceptor, retryEntry, blockDataset, UnknownRecordError,
  type ClassifiedFailure, type LogEntry, type OfflineFiles, type OfflineDataset, type OfflineManifest, type OfflinePack, type QueuedAction,
  type Row, type StoredRecord, type SyncResult, type WireTransport,
} from './engine.ts';
import { registerRestSourceInterceptor } from '../http/restInterceptor.ts';
import { digest } from './digest.ts';
import type { KeyValueStore } from './digest.ts';
import type { OpenOfflineStore } from './databases.ts';
import { agoText, offlineTexts } from './offlineTexts.ts';
import { keepFilesLocally, type FileBytes } from './localFiles.ts';

type Json = Record<string, unknown>;

/** The request the controller was about to send (MateuApiClient `RunActionParams`, the part read here). */
export interface OfflineRequest {
  route: string;
  consumedRoute: string;
  actionId: string;
  serverSideType: string | null;
  initiatorComponentId: string;
  componentState: Json;
  parameters: Json;
}

/** Where the app's app-level actions go: its root route and its class. */
export interface AppTarget {
  route: string;
  serverSideType: string | null;
}

/** What the old keychain queue offers the migration (OfflineQueue's own API). */
export interface LegacyQueue {
  list(): Promise<{ key: string; request: object; label: string; createdAt: number; state: 'pending' | 'refused'; error?: string }[]>;
  readonly status: 'ok' | 'recovered' | 'damaged' | 'unavailable';
  cancel(key: string): Promise<void>;
}

export interface OfflineSessionPorts {
  uiId: string;
  owner: string;
  /** the owner's database (null: none on this platform) */
  openStore: () => Promise<OpenOfflineStore | null>;
  closeStore?: () => Promise<void>;
  /** plain metadata (activation, hub counts): never a record value */
  meta: KeyValueStore;
  /** one app-level Mateu action (`_offline-*`), with these headers; the answer's increment */
  call: (app: AppTarget, actionId: string, parameters: Json, headers: Record<string, string>) => Promise<unknown>;
  /** a queued request sent again as it was, with these headers */
  sendAction: (action: QueuedAction, headers: Record<string, string>) => Promise<unknown>;
  currentOwner: () => Promise<string | null>;
  online: () => boolean;
  unmetered: () => Promise<boolean>;
  classify: (error: unknown) => ClassifiedFailure;
  locale: () => string | null | undefined;
  legacyQueue?: () => LegacyQueue | null;
  clock?: { now(): number };
  newId?: () => string;
  /** where a file chosen offline is kept (localFiles.ts); absent: file values stay as they came */
  files?: FileBytes;
  /** the engine's upload port for those files (localFiles.ts `createFilesPort`) */
  offlineFiles?: OfflineFiles;
  /** a notice for the user (a toast) */
  notify?: (text: string, tone: 'info' | 'warning' | 'error') => void;
  /**
   * Whether THIS instance runs the syncs (the web: only the leader tab of the browser does; absent =
   * always). When it does not, `syncElsewhere` is told instead (the web asks the leader tab).
   */
  maySync?: () => boolean;
  syncElsewhere?: () => void;
  /**
   * How long after a sync the next one runs on its own while the UI stays open (default
   * {@link PERIODIC_SYNC_MS}; 0 = never): new server data reaches an open screen without a focus, a
   * reconnection or "Sync now".
   */
  periodicSyncMs?: number;
}

/** The sync that runs on its own while an offline-capable UI stays open: every 15 minutes. */
export const PERIODIC_SYNC_MS = 15 * 60_000;

export interface DatasetStatus {
  name: string;
  direction: string;
  records: number;
  lastSyncedAt: number | null;
  skipped: 'wifiOnly' | 'onDemand' | null;
  estimatedRecords: number | null;
}

export interface OfflineStatus {
  active: boolean;
  syncing: boolean;
  pending: number;
  attention: number;
  datasets: DatasetStatus[];
  /** the old keychain queue could not be read: kept untouched, shown */
  legacyDamaged: boolean;
  /** the old queue was moved in from its previous copy (check it) */
  legacyRecovered: boolean;
  lastOutcome: SyncResult['outcome'] | null;
}

/** What the screen on view is, offline-wise (the stale / first-use line). */
export interface OfflineScreen {
  dataset: string;
  local: boolean;
  /** the record on screen was changed here and not yet accepted */
  notSynced?: boolean;
}

const ACTIVE_KEY = (uiId: string, owner: string) => `mateu.offline.${uiId.replace(/[^A-Za-z0-9._-]/g, '_')}.active.${digest(owner)}`;
/** The hub row's counts (pending / attention) of a UI and owner — numbers only. */
export const countsKeyOf = (uiId: string, owner: string) => `mateu.offline.${uiId.replace(/[^A-Za-z0-9._-]/g, '_')}.counts.${digest(owner)}`;

export const MANIFEST_META = 'offline.manifest';
export const PACK_META = (route: string) => `offline.pack.${route}`;
const SHELL_META = (route: string) => `offline.shell.${route}`;
const MIGRATED_META = 'offline.legacyMigrated';

const trim = (s: string): string => trimSlashes(s);

/** The fragment state field a crud keeps its sub-route in. */
const ROUTE_FIELD = '_route';

/** Every listener's view of the status. */
type Listener = (status: OfflineStatus) => void;

export class OfflineSession {
  private readonly ports: OfflineSessionPorts;
  private store: OpenOfflineStore | null = null;
  private opening: Promise<OpenOfflineStore | null> | null = null;
  private app: AppTarget | null = null;
  private manifest: OfflineManifest | null = null;
  private packs = new Map<string, OfflinePack>();
  private transport: WireTransport | null = null;
  private listeners = new Set<Listener>();
  private screenListeners = new Set<(screen: OfflineScreen | null) => void>();
  private currentScreen: OfflineScreen | null = null;
  private state: OfflineStatus = { active: false, syncing: false, pending: 0, attention: 0, datasets: [], legacyDamaged: false, legacyRecovered: false, lastOutcome: null };
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private periodicTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  /** Settles once `resume` has looked for an earlier activation (a first load waits for it). */
  ready: Promise<unknown> = Promise.resolve();

  constructor(ports: OfflineSessionPorts) {
    this.ports = ports;
  }

  get owner(): string {
    return this.ports.owner;
  }

  get status(): OfflineStatus {
    return this.state;
  }

  get active(): boolean {
    return this.state.active;
  }

  get texts() {
    return offlineTexts(this.ports.locale());
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  subscribeScreen(listener: (screen: OfflineScreen | null) => void): () => void {
    this.screenListeners.add(listener);
    listener(this.currentScreen);
    return () => this.screenListeners.delete(listener);
  }

  private now(): number {
    return this.ports.clock ? this.ports.clock.now() : Date.now();
  }

  private set(patch: Partial<OfflineStatus>): void {
    this.state = { ...this.state, ...patch };
    for (const l of [...this.listeners]) l(this.state);
  }

  // ── lifecycle ───────────────────────────────────────────────────────────────────────────

  /** Opens a UI that was offline-capable before: its database, manifest and packs, at once. */
  async resume(): Promise<boolean> {
    let remembered: AppTarget | null = null;
    try {
      const raw = await this.ports.meta.get(ACTIVE_KEY(this.ports.uiId, this.ports.owner));
      remembered = raw ? (JSON.parse(raw) as AppTarget) : null;
    } catch {
      remembered = null;
    }
    if (!remembered) return false;
    return this.activate(remembered, false);
  }

  /** The app said it has offline data (`AppDto.offline`): from now on this UI works offline. */
  async activate(app: AppTarget, syncNow = true): Promise<boolean> {
    if (this.closed) return false;
    this.app = app;
    const store = await this.openStore();
    if (!store) return false;
    if (!this.state.active) {
      await this.ports.meta.set(ACTIVE_KEY(this.ports.uiId, this.ports.owner), JSON.stringify(app)).catch(() => undefined);
      this.manifest = ((await store.getMeta(MANIFEST_META)) as OfflineManifest | undefined) ?? null;
      for (const r of this.manifest?.routes ?? []) {
        const pack = (await store.getMeta(PACK_META(r.route))) as OfflinePack | undefined;
        if (pack) this.packs.set(r.route, pack);
      }
      this.set({ active: true });
      this.registerRestInterceptor();
      await this.migrateLegacyQueue();
      await this.refreshStatus();
    }
    if (syncNow) void this.sync();
    return true;
  }

  private openStore(): Promise<OpenOfflineStore | null> {
    if (this.store) return Promise.resolve(this.store);
    if (!this.opening) {
      this.opening = this.ports.openStore().then((s) => {
        this.store = s;
        if (!s) this.opening = null;
        return s;
      }, () => {
        this.opening = null;
        return null;
      });
    }
    return this.opening;
  }

  /**
   * YAML pages offline (protocol.md §7): every call of a REST source a dataset binds (`rest:` in
   * offline.yaml) goes through the engine's interceptor — answered from this database when the
   * connection is down or the call fails as a connection failure, a write recorded as a change.
   * The hook is process-wide (core/restFetch.ts calls it): the UI that activated last holds it.
   */
  private registerRestInterceptor(): void {
    const store = this.store;
    if (!store) return;
    const intercept = createOfflineRestInterceptor({
      store,
      datasets: () => this.manifest?.datasets ?? [],
      isOffline: () => !this.ports.online(),
      newId: this.ports.newId,
      clock: this.ports.clock,
    });
    this.restInterceptor = async (call, online) => {
      const out = await intercept(call, online);
      // a write answered here is a change of the log: the indicator and the hub count it
      if (call.method !== 'GET') void this.refreshStatus();
      return out;
    };
    registerRestSourceInterceptor(this.restInterceptor);
    currentRestInterceptor = this.restInterceptor;
  }
  private restInterceptor: Parameters<typeof registerRestSourceInterceptor>[0] = null;

  /** Sign-out / another person: the database is closed (it stays on the device, locked). */
  async close(): Promise<void> {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.periodicTimer) clearTimeout(this.periodicTimer);
    this.periodicTimer = null;
    await this.running?.catch(() => undefined); // a sync under way finishes first
    if (this.restInterceptor && currentRestInterceptor === this.restInterceptor) {
      registerRestSourceInterceptor(null);
      currentRestInterceptor = null;
    }
    this.restInterceptor = null;
    this.store = null;
    this.opening = null;
    await this.ports.closeStore?.().catch(() => undefined);
    this.set({ active: false });
  }

  /** How many changes still wait (the sign-out warning). */
  async pendingCount(): Promise<number> {
    if (!this.store) return 0;
    const counts = logCounts(await this.store.readLog());
    return counts.pending + counts.attention;
  }

  /** Signing out: the datasets declared `wipeOnSignOut` lose their records (their pending changes stay). */
  async signOut(): Promise<void> {
    const store = this.store;
    if (store && this.manifest) {
      const wiped = this.manifest.datasets.filter((d) => d.wipeOnSignOut).map((d) => d.name);
      await store.transaction(async () => {
        for (const name of wiped) {
          await store.clearDataset(name);
          await store.setCursor(name, null);
          await store.setMeta(lastSyncedAtKey(name), undefined);
        }
      });
    }
    await this.close();
  }

  // ── migration of the keychain queue (§5.2) ──────────────────────────────────────────────

  private async migrateLegacyQueue(): Promise<void> {
    const store = this.store;
    const queue = this.ports.legacyQueue?.() ?? null;
    if (!store || !queue) return;
    const items = await queue.list().catch(() => null);
    if (queue.status === 'damaged' || queue.status === 'unavailable' || items === null) {
      // never read as empty, never written over: it stays in the keychain, shown with its own discard
      this.set({ legacyDamaged: queue.status === 'damaged' || items === null });
      return;
    }
    if (items.length === 0) return;
    const recovered = queue.status === 'recovered';
    await store.transaction(async () => {
      let log = await store.readLog();
      for (const item of items) {
        if (log.some((e) => e.changeId === item.key)) continue; // moved before, not yet cancelled there
        const request = item.request as unknown as Json;
        const action = { ...request, label: item.label } as unknown as QueuedAction;
        // the item's key stays its changeId: the first attempt already carried it as Idempotency-Key
        log = appendAction(log, action, { newId: () => item.key, now: () => item.createdAt });
        if (item.state === 'refused') {
          log = log.map((e) => (e.changeId === item.key ? { ...e, status: 'rejected', error: { message: item.error } } : e));
        }
      }
      await store.writeLog(log);
      await store.setMeta(MIGRATED_META, this.now());
    });
    for (const item of items) await queue.cancel(item.key).catch(() => undefined);
    if (recovered) this.set({ legacyRecovered: true });
  }

  acknowledgeRecovery(): void {
    this.set({ legacyRecovered: false });
  }

  // ── sync ────────────────────────────────────────────────────────────────────────────────

  private guarded<T>(work: () => Promise<T>): Promise<T> {
    return (async () => {
      const now = await this.ports.currentOwner().catch(() => null);
      // only ever as the database's owner: anyone else (or nobody) and nothing is sent
      if (now !== this.ports.owner) throw Object.assign(new Error('HTTP 401: not the owner'), { status: 401 });
      return work();
    })();
  }

  private transportOf(): WireTransport {
    if (!this.transport) {
      this.transport = createWireTransport(
        (actionId, parameters, headers) => this.guarded(() => this.ports.call(this.app!, actionId, parameters, headers ?? {})),
        (action, headers) => this.guarded(() => this.ports.sendAction(action, headers)),
      );
    }
    return this.transport;
  }

  /** Sync now: manifest, packs, then push + pull. One at a time; a call while one runs joins it. */
  sync(): Promise<SyncResult | null> {
    if (!this.state.active || !this.store || !this.app || this.closed) return Promise.resolve(null);
    if (this.ports.maySync && !this.ports.maySync()) {
      this.ports.syncElsewhere?.();
      return Promise.resolve(null);
    }
    if (this.running) return this.running;
    this.running = this.syncOnce().finally(() => {
      this.running = null;
    });
    return this.running;
  }
  private running: Promise<SyncResult | null> | null = null;

  private async syncOnce(): Promise<SyncResult | null> {
    const store = this.store!;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.periodicTimer) clearTimeout(this.periodicTimer);
    this.periodicTimer = null;
    this.set({ syncing: true });
    let result: SyncResult | null = null;
    try {
      if (this.ports.online()) await this.refreshManifest().catch((e) => this.logFailure('manifest', e));
      const datasets = this.manifest?.datasets ?? [];
      const files = this.ports.offlineFiles;
      const engine = createSyncEngine({
        store,
        transport: this.transportOf(),
        datasets,
        classify: this.ports.classify,
        clock: this.ports.clock,
        newId: this.ports.newId,
        unmetered: () => this.ports.unmetered(),
        // a file goes up as whoever attached it, like the change it belongs to
        files: files && { upload: (ref, ticket) => this.guarded(() => files.upload(ref, ticket)), release: (ref) => files.release(ref) },
      });
      result = await engine.sync();
      this.report(result);
    } catch (e) {
      this.logFailure('sync', e);
    } finally {
      await this.refreshStatus();
      this.set({ syncing: false, lastOutcome: result?.outcome ?? this.state.lastOutcome });
    }
    if (result?.retryAfterMs && !this.closed) this.retryTimer = setTimeout(() => void this.sync(), result.retryAfterMs);
    else this.schedulePeriodic();
    return result;
  }

  /**
   * The next sync on its own (`periodicSyncMs`), while the UI stays open and active. With no
   * connection at that moment it waits another period: reconnection has its own trigger.
   */
  private schedulePeriodic(): void {
    const every = this.ports.periodicSyncMs ?? PERIODIC_SYNC_MS;
    if (this.closed || !this.state.active || !(every > 0)) return;
    if (this.periodicTimer) clearTimeout(this.periodicTimer);
    this.periodicTimer = setTimeout(() => {
      this.periodicTimer = null;
      if (this.closed || !this.state.active) return;
      if (this.ports.online()) void this.sync();
      else this.schedulePeriodic();
    }, every);
    // never what keeps a process alive (node tests, a closing app)
    (this.periodicTimer as { unref?: () => void }).unref?.();
  }

  private logFailure(what: string, e: unknown): void {
    console.warn(`[Mateu] offline: ${what} failed (${this.ports.classify(e).kind})`);
  }

  private report(result: SyncResult): void {
    const t = this.texts;
    if (result.pushed > 0) this.ports.notify?.(t.sent(result.pushed), 'info');
    for (const n of result.notices) {
      if (n.kind === 'discarded') this.ports.notify?.(t.discardedNotice(n.key), 'warning');
    }
    if (result.outcome === 'signInNeeded') this.ports.notify?.(t.signInToSync, 'warning');
  }

  /** The manifest, the packs of its screens (kept for offline), and revocation of what left it. */
  private async refreshManifest(): Promise<void> {
    const store = this.store!;
    const transport = this.transportOf();
    const answered = await transport.manifest();
    const before = this.manifest;
    const listed = new Set(answered.datasets.map((d) => d.name));
    // the session is over: what the device holds and isn't listed waits for its owner to sign in again
    const waiting = answered.signedOut ? (before?.datasets ?? []).filter((d) => !listed.has(d.name)) : [];
    const manifest: OfflineManifest = {
      datasets: [...answered.datasets, ...waiting],
      routes: [...answered.routes, ...(before?.routes ?? []).filter((r) => waiting.some((d) => d.name === r.dataset))],
    };
    const names = new Set(manifest.datasets.map((d) => d.name));
    // a dataset the manifest no longer lists: the caller may not hold it any more (§8)
    for (const old of before?.datasets ?? []) {
      if (names.has(old.name)) continue;
      await store.transaction(async () => {
        await store.clearDataset(old.name);
        await store.setCursor(old.name, null);
        await store.setMeta(lastSyncedAtKey(old.name), undefined);
        await store.writeLog(blockDataset(await store.readLog(), old.name));
      });
    }
    this.manifest = manifest;
    await store.setMeta(MANIFEST_META, manifest);
    for (const r of answered.routes) {
      try {
        const pack = await transport.pack(r.route);
        this.packs.set(r.route, pack);
        await store.setMeta(PACK_META(r.route), pack);
        if (pack.indexFields?.length) await store.setIndexFields?.(pack.dataset, pack.indexFields);
      } catch (e) {
        this.logFailure(`pack ${r.route}`, e);
      }
    }
    for (const r of before?.routes ?? []) {
      if (!manifest.routes.some((x) => x.route === r.route)) {
        this.packs.delete(r.route);
        await store.setMeta(PACK_META(r.route), undefined);
      }
    }
  }

  /**
   * Reads the manifest, the packs and the counts again: another tab of the browser shares this
   * database and may have synced (new packs, new data) or recorded changes.
   */
  async refresh(): Promise<void> {
    const store = this.store;
    if (!store || !this.state.active) return;
    const manifest = ((await store.getMeta(MANIFEST_META)) as OfflineManifest | undefined) ?? null;
    if (manifest) {
      this.manifest = manifest;
      const packs = new Map<string, OfflinePack>();
      for (const r of manifest.routes) {
        const pack = (await store.getMeta(PACK_META(r.route))) as OfflinePack | undefined;
        if (pack) packs.set(r.route, pack);
      }
      this.packs = packs;
    }
    await this.refreshStatus();
  }

  private async refreshStatus(): Promise<void> {
    const store = this.store;
    if (!store) return;
    const log = await store.readLog();
    const counts = logCounts(log);
    const unmetered = await this.ports.unmetered().catch(() => false);
    const datasets: DatasetStatus[] = [];
    for (const d of this.manifest?.datasets ?? []) {
      const records = (await store.getRecords(d.name)).length;
      const last = (await store.getMeta(lastSyncedAtKey(d.name))) as number | undefined;
      datasets.push({
        name: d.name,
        direction: String(d.direction),
        records,
        lastSyncedAt: typeof last === 'number' ? last : null,
        skipped: await preloadSkip(store, d, unmetered),
        estimatedRecords: typeof d.estimatedRecords === 'number' ? d.estimatedRecords : null,
      });
    }
    this.set({ pending: counts.pending, attention: counts.attention, datasets });
    // the record on screen may have just been accepted (its "Not synced" goes)
    if (this.screenAt) await this.noteScreen(this.screenAt.route, this.screenAt.local);
    await this.ports.meta.set(countsKeyOf(this.ports.uiId, this.ports.owner), JSON.stringify(counts)).catch(() => undefined);
    OfflineSession.changed(this.ports.uiId);
  }

  /** Hub badges listen here (a UI's counts changed). */
  static onAnyChange(listener: (uiId: string) => void): () => void {
    anyChange.add(listener);
    return () => anyChange.delete(listener);
  }
  static changed(uiId: string): void {
    for (const l of [...anyChange]) l(uiId);
  }

  /** An `onDemand` dataset is downloaded now (the Sync screen's "Download for offline"). */
  async download(dataset: string): Promise<void> {
    if (!this.store) return;
    await requestDataset(this.store, dataset);
    await this.sync();
  }

  // ── the log, for the Sync screen ────────────────────────────────────────────────────────

  async entries(): Promise<LogEntry[]> {
    // someone else signed in on this page: the changes wait for their owner, and aren't shown
    if (!(await this.isOwnedNow())) return [];
    return this.store ? (await this.store.readLog()).filter((e) => e.status !== 'done') : [];
  }

  async retry(changeId: string): Promise<void> {
    await this.editLog((log) => retryEntry(log, changeId));
    void this.sync();
  }

  /** Discards a change; a never-sent create / delete gives the record back its server value. */
  async discard(changeId: string): Promise<void> {
    const store = this.store;
    if (!store) return;
    await store.transaction(async () => {
      const log = await store.readLog();
      const entry = log.find((e) => e.changeId === changeId);
      if (!entry) return;
      let next = discardEntry(log, changeId);
      if (entry.kind === 'change') {
        const rest = next.filter((e) => e.dataset === entry.dataset && e.key === entry.key && e.status !== 'done');
        const record = await store.getRecord(entry.dataset, entry.key);
        if (rest.length === 0 && record) {
          if (record.base === null) await store.deleteRecord(entry.dataset, entry.key);
          else {
            // the next change is made on what the server has: compared with it and sent with its version
            const server = record.serverRecord ?? record.base;
            const vf = (await store.getMeta(versionFieldKey(entry.dataset))) as string | null | undefined;
            const version = record.serverRecord && vf ? record.serverRecord[vf] : record.version;
            await store.putRecord({ ...record, record: server, base: server, version, deleted: false, localStatus: 'clean', serverChanged: false, serverRecord: null });
          }
        }
        if (rest.length > 0 && entry.op === 'create') {
          // the later changes of a record that never reached the server go with it
          next = discardRecord(next, entry.dataset, entry.key);
          await store.deleteRecord(entry.dataset, entry.key);
        }
      }
      await store.writeLog(next);
    });
    await this.refreshStatus();
  }

  /** The RecordMerge of a conflicted change (labels from the pack's form). */
  async conflictView(changeId: string): Promise<Json | null> {
    const store = this.store;
    if (!store) return null;
    const entry = (await store.readLog()).find((e) => e.changeId === changeId);
    if (!entry) return null;
    const local = await store.getRecord(entry.dataset, entry.key);
    const def = this.datasetOf(entry.dataset);
    const view = conflictRecordMerge(entry, local, {
      labels: this.labelsOf(entry.dataset),
      ignore: [def?.key ?? 'id', (def as Json | undefined)?.['versionField'] as string ?? 'version'].filter(Boolean),
      lang: this.ports.locale() ?? undefined,
    });
    return view as unknown as Json | null;
  }

  /** The RecordMerge's button: the decision becomes a new change on the server's current version. */
  async resolve(parameters: Json): Promise<void> {
    if (!this.store) return;
    await resolveFromMerge({ store: this.store, newId: this.ports.newId, clock: this.ports.clock }, parameters);
    await this.refreshStatus();
    void this.sync();
  }

  private async editLog(edit: (log: LogEntry[]) => LogEntry[]): Promise<void> {
    const store = this.store;
    if (!store) return;
    await store.transaction(async () => store.writeLog(edit(await store.readLog())));
    await this.refreshStatus();
  }

  /** An `@Action(offline = QUEUE)` request kept in the log (instead of the keychain queue). */
  async enqueueAction(request: Json, key: string, label: string): Promise<boolean> {
    const store = this.store;
    if (!store) return false;
    if (!(await this.isOwnedNow())) return false;
    await store.transaction(async () => {
      const log = await store.readLog();
      if (log.some((e) => e.changeId === key)) return;
      await store.writeLog(appendAction(log, { ...request, label } as unknown as QueuedAction, { newId: () => key, now: () => this.now() }));
    });
    await this.refreshStatus();
    return true;
  }

  private async isOwnedNow(): Promise<boolean> {
    return (await this.ports.currentOwner().catch(() => null)) === this.ports.owner;
  }

  // ── local answers ───────────────────────────────────────────────────────────────────────

  private datasetOf(name: string): OfflineDataset | undefined {
    return this.manifest?.datasets.find((d) => d.name === name);
  }

  private labelsOf(dataset: string): Record<string, string> {
    const labels: Record<string, string> = {};
    const pack = [...this.packs.values()].find((p) => p.dataset === dataset);
    const walk = (n: unknown) => {
      if (Array.isArray(n)) n.forEach(walk);
      else if (n && typeof n === 'object') {
        const o = n as Json;
        if (o['type'] === 'FormField' && typeof o['fieldId'] === 'string' && typeof o['label'] === 'string') labels[o['fieldId'] as string] = o['label'] as string;
        Object.values(o).forEach(walk);
      }
    };
    walk(pack?.edit ?? pack?.view);
    return labels;
  }

  /** The pack whose screen `route` is (a sub-route of), or null. */
  packOf(route: string): OfflinePack | null {
    if (!this.state.active) return null;
    for (const pack of this.packs.values()) if (offlineRouteOf(pack, route)) return pack;
    return null;
  }

  /**
   * Keeps a piece of a screen's STRUCTURE for offline (no record value — the caller's rule), in the
   * owner's database: the web keeps the crud mediator a route's first load answers, which the pack
   * (the screens it opens) does not carry. Null removes it.
   */
  async keepStructure(key: string, value: unknown): Promise<void> {
    await this.store?.setMeta(`offline.structure.${key}`, value ?? undefined).catch(() => undefined);
  }

  async keptStructure(key: string): Promise<unknown> {
    return (await this.store?.getMeta(`offline.structure.${key}`).catch(() => undefined)) ?? null;
  }

  /** The routes the offline copy answers (the manifest's screens). */
  offlineRoutes(): string[] {
    return (this.manifest?.routes ?? []).map((r) => r.route);
  }

  /** The key field of the dataset whose screen `route` is (`id` by default). */
  keyFieldOf(route: string): string {
    const pack = this.packOf(route);
    return (pack && this.datasetOf(pack.dataset)?.key) || 'id';
  }

  /** The screen pack of a dataset (the Sync screen's Edit goes to its record). */
  packOfDataset(dataset: string): OfflinePack | null {
    return [...this.packs.values()].find((p) => p.dataset === dataset) ?? null;
  }

  /** Whether this request is one this session may answer when the server cannot. */
  covers(request: OfflineRequest): boolean {
    if (!this.state.active) return false;
    return this.packOf(request.route) !== null || this.isShellLoad(request);
  }

  private isShellLoad(request: OfflineRequest): boolean {
    return request.actionId === '' && request.consumedRoute === '_empty';
  }

  /** An online answer passed by: the shell is kept for offline, onDemand datasets asked for, rows marked. */
  async observe(request: OfflineRequest, increment: unknown): Promise<unknown> {
    // the app shell says it has offline data (`AppDto.offline`): activate on the first such answer
    if (!this.state.active) {
      const app = offlineAppOf(increment);
      if (app) await this.activate(app, true);
    }
    const store = this.store;
    if (!this.state.active || !store) return increment;
    if (this.isShellLoad(request)) {
      await store.setMeta(SHELL_META(trim(request.route)), increment).catch(() => undefined);
      return increment;
    }
    const pack = this.packOf(request.route);
    if (!pack) return increment;
    const def = this.datasetOf(pack.dataset);
    if (request.actionId === '' && def && String(def.preload ?? '').toLowerCase().replace(/[-_]/g, '') === 'ondemand') {
      if ((await store.getMeta(requestedKey(def.name))) !== true) void this.download(def.name);
    }
    if (request.actionId === 'search') return this.markRows(increment, pack);
    return increment;
  }

  /** A listing's rows of records changed here and not yet accepted carry `_mateuNotSynced`. */
  private async markRows(increment: unknown, pack: OfflinePack): Promise<unknown> {
    const store = this.store;
    if (!store) return increment;
    const def = this.datasetOf(pack.dataset);
    const keyField = def?.key ?? 'id';
    const local = new Map<string, StoredRecord>();
    for (const r of await store.getRecords(pack.dataset, { includeDeleted: true })) if (r.localStatus !== 'clean') local.set(r.key, r);
    if (local.size === 0) return increment;
    const inc = increment as Json;
    for (const f of (inc['fragments'] as Json[] | undefined) ?? []) {
      const data = f['data'] as Json | undefined;
      for (const v of Object.values(data ?? {})) {
        const content = ((v as Json | null)?.['page'] as Json | undefined)?.['content'];
        if (!Array.isArray(content)) continue;
        for (const row of content as Json[]) {
          const r = local.get(String(row[keyField] ?? ''));
          if (r) row['_mateuNotSynced'] = r.localStatus;
        }
      }
    }
    return increment;
  }

  /** The screen the main view now shows (for the stale / first-use line). */
  private screenAt: { route: string; local: boolean } | null = null;

  async noteScreen(route: string, local: boolean): Promise<void> {
    this.screenAt = { route, local };
    const pack = this.packOf(route);
    const next: OfflineScreen | null = pack ? { dataset: pack.dataset, local } : null;
    const at = pack ? offlineRouteOf(pack, route) : null;
    if (next && at?.key && this.store) {
      const record = await this.store.getRecord(pack!.dataset, at.key).catch(() => null);
      if (record && record.localStatus !== 'clean') next.notSynced = true;
    }
    if (JSON.stringify(next) === JSON.stringify(this.currentScreen)) return;
    this.currentScreen = next;
    for (const l of [...this.screenListeners]) l(next);
  }

  /**
   * The "Offline — data from 2 h ago" / "Connect once…" line of a dataset (null: nothing to say).
   * "Offline — data from …" only while OFFLINE: once the connection is back (and the bar says "Synced")
   * a screen still showing the device's copy says nothing — unless that copy is older than the
   * dataset's `keepFor`, then "Data from …" (no "Offline").
   */
  screenLine(screen: OfflineScreen | null, online = false): { kind: 'stale' | 'firstUse'; text: string } | null {
    if (!screen) return null;
    const d = this.state.datasets.find((x) => x.name === screen.dataset);
    const def = this.datasetOf(screen.dataset);
    if (!def || String(def.direction).toLowerCase() === 'up') return null;
    if (!d || d.lastSyncedAt === null) return { kind: 'firstUse', text: this.texts.firstUse };
    if (!screen.local) return null;
    const ago = agoText(this.texts, d.lastSyncedAt, this.now());
    if (!online) return { kind: 'stale', text: this.texts.stale(ago) };
    const keepFor = def.keepForSeconds;
    if (keepFor && keepFor > 0 && this.now() - d.lastSyncedAt > keepFor * 1000) return { kind: 'stale', text: this.texts.outdated(ago) };
    return null;
  }

  /** A change about to be recorded: the files its file fields carry go to the device's folder. */
  private async withLocalFiles<T extends { record?: Row | null; changedFields?: Row | null }>(def: OfflineDataset, change: T): Promise<T> {
    const fields = def.fileFields ?? [];
    if (!this.ports.files || fields.length === 0) return change;
    const newId = this.ports.newId ?? (() => String(this.now()));
    const out = { ...change };
    if (out.record) out.record = await keepFilesLocally(out.record, fields, this.ports.files, newId);
    if (out.changedFields) {
      for (const f of fields) if (f in out.changedFields && out.record && f in out.record) out.changedFields = { ...out.changedFields, [f]: out.record[f] };
    }
    return out;
  }

  /**
   * The UI's line while it is offline and the screen on view says nothing of its own (a tab kept
   * mounted, a screen of no dataset): its data as old as the OLDEST dataset copy — or, with nothing
   * downloaded yet, "Connect once to download the data".
   */
  offlineLine(): { kind: 'stale' | 'firstUse'; text: string } | null {
    const pulled = this.state.datasets.filter((d) => d.direction.toLowerCase() !== 'up' && d.skipped === null);
    if (pulled.length === 0) return null;
    const synced = pulled.map((d) => d.lastSyncedAt).filter((v): v is number => v !== null);
    if (synced.length === 0) return { kind: 'firstUse', text: this.texts.firstUse };
    return { kind: 'stale', text: this.texts.stale(agoText(this.texts, Math.min(...synced), this.now())) };
  }

  /**
   * The local answer of `request` (null: not one to answer here — the original failure stands).
   * `queueable`: the action declared `offline: "queue"` — its own path (the log) takes it.
   */
  async answer(request: OfflineRequest, queueable = false): Promise<unknown | null> {
    const store = this.store;
    if (!this.state.active || !store) return null;
    if (this.isShellLoad(request)) {
      const shell = await store.getMeta(SHELL_META(trim(request.route)));
      return shell ?? null;
    }
    const pack = this.packOf(request.route);
    if (!pack) return null;
    const def = this.datasetOf(pack.dataset);
    if (!def) return null;
    const at = offlineRouteOf(pack, request.route)!;
    const id = request.actionId;
    const t = this.texts;
    const initiator = request.initiatorComponentId;
    if (!answersOffline(pack, id)) {
      if (queueable) return null;
      return messageAnswer(t.needsConnection, t.needsConnectionText, 'warning');
    }
    const records = () => store.getRecords(pack.dataset);
    if (id === '' || id === '__load__') {
      if (at.kind === 'list') return retarget(answerLoad(pack, request.route, null), initiator);
      const record = at.key ? await store.getRecord(pack.dataset, at.key) : null;
      const answer = answerLoad(pack, request.route, record);
      if (!answer) return messageAnswer(null, t.notOnDevice, 'warning');
      if (at.kind === 'create' || !record) return retarget(answer, initiator);
      // as online: titled by what the record is called, its lookups showing the chosen records' labels
      const labelled = await Promise.all(lookupKeysOf(pack, record.record).map(async ({ field, lookup, keys }) => ({
        field,
        options: await Promise.all(keys.map(async (key) => ({
          value: key,
          label: lookupLabelOf(lookup, key, (await store.getRecord(lookup.dataset, key).catch(() => null))?.record ?? null),
        }))),
      })));
      return retarget(relabel(withLookupData(answer, labelled), recordTitleOf(pack, record.record, record.key)), initiator);
    }
    if (id === 'search') {
      const answer = answerSearch(pack, await records(), request.componentState, initiator);
      return this.markRows(answer, pack);
    }
    const lookupField = lookupFieldOfAction(id);
    if (lookupField) {
      const lookup = lookupOf(pack, lookupField);
      if (!lookup) return messageAnswer(t.needsConnection, t.needsConnectionText, 'warning');
      const keyField = this.datasetOf(lookup.dataset)?.key ?? 'id';
      return answerLookupSearch(lookupField, lookup, keyField, await store.getRecords(lookup.dataset), request.parameters, initiator);
    }
    const base = trim(pack.route);
    // the crud's own route: the renderer composes the screen it moves to under it (a listing answered
    // here may have skipped the shell's hop that would have set it)
    const crudRoute = `/${base}`;
    const keyField = def.key ?? 'id';
    switch (id) {
      case 'view': {
        const key = String(request.parameters[keyField] ?? request.parameters['id'] ?? at.key ?? '');
        if (!key) return null;
        return flip(initiator, crudRoute, `/${key}`, `/${base}/${key}`);
      }
      case 'new':
        return pack.create ? flip(initiator, crudRoute, '/new', `/${base}/new`) : messageAnswer(t.needsConnection, t.needsConnectionText, 'warning');
      case 'edit':
        return at.key && pack.edit ? flip(initiator, crudRoute, `/${at.key}/edit`, `/${base}/${at.key}/edit`) : null;
      case 'cancel-edit':
        return at.key ? flip(initiator, crudRoute, `/${at.key}`, `/${base}/${at.key}`, true) : null;
      case 'cancel-new':
        return flip(initiator, crudRoute, '/list', `/${base}`, true);
      case 'save': {
        if (!at.key) return null;
        const stored = await store.getRecord(pack.dataset, at.key);
        if (!stored) return messageAnswer(null, t.notOnDevice, 'warning');
        const write = changeForSave(pack, stored, request.componentState, this.ports.locale() ?? undefined);
        if (!write.ok) return validationAnswer(t.validation, write.fieldErrors);
        await recordLocalChange({ store, newId: this.ports.newId, clock: this.ports.clock }, def, await this.withLocalFiles(def, write.change));
        await this.refreshStatus();
        return flip(initiator, crudRoute, `/${at.key}`, `/${base}/${at.key}`, true, t.savedOffline);
      }
      case 'create': {
        const write = changeForCreate(pack, request.componentState, this.ports.locale() ?? undefined);
        if (!write.ok) return validationAnswer(t.validation, write.fieldErrors);
        // Saved again: a New form that stays open (.NET, Python) carries the _route of the record it created
        const made = String(request.componentState[ROUTE_FIELD] ?? '').replace(/^\//, '');
        const again = made ? await store.getRecord(pack.dataset, made) : null;
        const change = again
          ? { op: 'update' as const, key: made, record: { ...again.record, ...write.change.record, [keyField]: again.record[keyField] ?? made } }
          : write.change;
        const { key } = await recordLocalChange({ store, newId: this.ports.newId, clock: this.ports.clock }, def, await this.withLocalFiles(def, change));
        await this.refreshStatus();
        return flip(initiator, crudRoute, `/${key}`, `/${base}/${key}`, true, t.savedOffline);
      }
      case 'delete': {
        const selected = request.componentState['crud_selected_items'];
        const keys = Array.isArray(selected)
          ? (selected as unknown[]).map((r) => (r && typeof r === 'object' ? (r as Json)[keyField] : r)).filter((k) => k !== null && k !== undefined).map(String)
          : at.key ? [at.key] : [];
        let done = 0;
        for (const change of changesForDelete(keys)) {
          try {
            await recordLocalChange({ store, newId: this.ports.newId, clock: this.ports.clock }, def, change);
            done++;
          } catch (e) {
            if (!(e instanceof UnknownRecordError)) throw e;
          }
        }
        await this.refreshStatus();
        const state = { ...request.componentState, crud_selected_items: [] };
        const answer = (await this.markRows(answerSearch(pack, await records(), state, initiator), pack)) as Json;
        answer['messages'] = [message(null, t.deletedOffline(done), 'info')];
        return answer;
      }
      default:
        return queueable ? null : messageAnswer(t.needsConnection, t.needsConnectionText, 'warning');
    }
  }
}

const anyChange = new Set<(uiId: string) => void>();
/** The REST interceptor registered now (an OfflineSession's), so closing another leaves it. */
let currentRestInterceptor: unknown = null;

/** The app of an answer whose App shell declares offline data (`AppDto.offline: true`), else null. */
export function offlineAppOf(increment: unknown): AppTarget | null {
  for (const f of ((increment as Json | null)?.['fragments'] as Json[] | undefined) ?? []) {
    const meta = (f?.['component'] as Json | null | undefined)?.['metadata'] as Json | undefined;
    if (meta?.['type'] === 'App' && meta['offline'] === true) {
      return { route: typeof meta['rootRoute'] === 'string' ? (meta['rootRoute'] as string) : '', serverSideType: (meta['serverSideType'] as string | null) ?? null };
    }
  }
  return null;
}

// ── answers in the server's shape ───────────────────────────────────────────────────────────

function emptyIncrement(): Json {
  return { commands: [], messages: [], fragments: [], banners: [], appendBanners: false, appData: null, appState: null };
}

function message(title: string | null, text: string, variant: 'info' | 'warning' | 'error' | 'success'): Json {
  return { variant, title, text, duration: variant === 'error' ? 0 : 4000 };
}

function messageAnswer(title: string | null, text: string, variant: 'info' | 'warning' | 'error'): Json {
  return { ...emptyIncrement(), messages: [message(title, text, variant)] };
}

function validationAnswer(title: string, fieldErrors: Record<string, string>): Json {
  return messageAnswer(title, Object.values(fieldErrors).join(' · '), 'error');
}

/**
 * The crud's own answer to view / new / edit / cancel / save / create: its `_route` moves (the
 * renderer then loads the screen it names) and the history follows — what the server answers.
 */
function flip(initiator: string, componentRoute: string, route: string, push: string, clean = false, saved?: string): Json {
  const out = emptyIncrement();
  out['commands'] = [{ targetComponentId: null, type: 'PushStateToHistory', data: push }, ...(clean ? [{ targetComponentId: null, type: 'MarkAsClean', data: null }] : [])];
  out['fragments'] = [{ targetComponentId: initiator, component: null, state: { [ROUTE_FIELD]: route, _componentRoute: componentRoute, _componentRouteEstablished: false }, data: null, action: 'Replace', containerId: null }]; // i18n-ok: wire values
  if (saved) out['messages'] = [message(null, saved, 'info')];
  return out;
}

/**
 * A template drawn from an EMPTY record is titled as one (`toString()` of nulls — "New work order"):
 * the window title, and every text equal to it, become the record's own name.
 */
function relabel(answer: unknown, label: string | null): unknown {
  if (!answer || !label) return answer;
  const inc = answer as Json;
  const titleCmd = ((inc['commands'] as Json[] | undefined) ?? []).find((c) => c['type'] === 'SetWindowTitle');
  const placeholder = typeof titleCmd?.['data'] === 'string' ? (titleCmd['data'] as string) : null;
  if (!placeholder) return answer;
  const swap = (v: unknown): unknown => {
    if (v === placeholder) return label;
    if (Array.isArray(v)) return v.map(swap);
    if (v && typeof v === 'object') {
      const out: Json = {};
      for (const [k, x] of Object.entries(v as Json)) out[k] = k === 'state' ? x : swap(x);
      return out;
    }
    return v;
  };
  return swap(answer);
}

/** A template answer aimed at the component that asked (the pack's were made with no initiator). */
function retarget(answer: unknown, initiator: string): unknown {
  if (!answer) return answer;
  const inc = answer as Json;
  for (const f of (inc['fragments'] as Json[] | undefined) ?? []) {
    if (f['targetComponentId'] === null || f['targetComponentId'] === undefined) f['targetComponentId'] = initiator;
    const component = f['component'] as Json | null | undefined;
    if (component && typeof component['id'] === 'string' && (component['id'] as string).startsWith('null_')) {
      component['id'] = `${initiator}_${(component['id'] as string).slice('null_'.length)}`;
    }
  }
  return inc;
}

export type { Row };
