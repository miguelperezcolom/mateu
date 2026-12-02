# Working without connection, then syncing — design (mobile first)

Status: **agreed, in progress** · 2026-11-29 · Scope: the React Native app (hub and fixed builds)
first; web/desktop later on the same engine. **Web client (Vaadin) built 2026-12-01** — see §10.1.

## 1. The goal

People using the Mateu app on a phone must be able to **operate with no signal** — a warehouse, a
basement, a road, a farm — and **sync when the connection comes back**. Operating means more than
looking at the last screen: opening records they never opened before, searching, filtering,
creating and editing, for the screens the app's author chose.

To do that, **some data has to live on the device**, and it moves in one of three directions:

| Direction | Example | On the device |
| --- | --- | --- |
| **Down** (server → device) | products, price lists, customers, checklists | read-only reference |
| **Up** (device → server) | inspections, meter readings, delivery notes, photos | created here, sent, maybe forgotten after |
| **Both** | work orders assigned to a technician, the stock of a van | read, edited here AND on the server → conflicts |

## 2. What exists today (and what it is not)

- **Fast start** (`hub/bundleCache.ts`, `core/screenSnapshots.ts`): the manifest, a static bundle and
  the LAST screens are kept. A snapshot **paints**; its OnLoads do not run, it is never a source of
  data. You can only see what you already saw.
- **Offline send queue** (`core/offlineQueue.ts`, `@Action(offline = QUEUE)`, experimental): an
  ACTION call is kept and replayed later, once (`Idempotency-Key`), in order, per owner, stored
  generationally in the keychain. It replays a **command**; it knows nothing about records, so a
  screen cannot show "what I changed" until the server answers.
- **Optimistic locking** (`@Version`), **record merge** (`RecordMerge`) and the **server-side gates**
  (`CrudWriteGate`, `ClientWritableFields`, `FieldAccess`) — reused below as they are.

The missing piece is **records on the device**: a local copy of chosen data, screens that read and
write it, and a protocol that reconciles it with the server.

## 3. Principles

1. **Mateu ships UI only.** Where the data comes from and where it goes is the app's: Mateu defines a
   **port** (like `CrudStore`, `FileStorage`), the app implements it. A default adapter over an
   existing `CrudStore` makes the simple case free.
2. **Declared, never inferred.** A dataset is offline because the author said so, with its direction.
   Nothing goes to a device by surprise.
3. **The server decides, always.** Everything that comes up is checked again by the same gates as an
   online save. The device is never trusted; offline only DELAYS the server's verdict.
4. **Offline screens are the ones whose behaviour the client can run**: listings, record forms, the
   create form, validation, filters — the shapes Mateu already describes as data. A Java method with
   business logic cannot run on the phone; such a button says "Needs a connection" (or is queued, if
   it declares `offline = QUEUE`, as today).
5. **One ordered log of what the user did** — record changes and queued actions together — so a
   queued action that refers to a record created offline is sent after it.
6. **Nothing is lost silently**: a refused or conflicting change stays visible until the user
   decides (same rule as the queue).

## 4. The model

### 4.1 Dataset

A **dataset** is a named collection of records of one type that a device may hold.

```java
@OfflineDataset(name = "work-orders", direction = SyncDirection.BOTH,
                conflicts = ConflictPolicy.ASK, keepFor = "7d")
public class WorkOrdersSync implements SyncSource<WorkOrder> { … }
```

Attributes:

| Attribute | Meaning |
| --- | --- |
| `name` | global, stable id (it is a storage key on thousands of devices) |
| `direction` | `DOWN` · `UP` · `BOTH` |
| `key` | the record's id field (default: `@PrimaryKey` / `id`, as CRUD) |
| `conflicts` | `SERVER_WINS` · `CLIENT_WINS` · `MERGE_FIELDS` · `ASK` (BOTH only; default `ASK`) |
| `keepFor` | max age of the local copy without a successful pull; after it the screens show the data as stale and (optional `refuseStale`) refuse to edit |
| `keepAfterPush` | UP only: keep the record on the device after the server accepted it (default false) |
| `maxRecords` | a ceiling the server enforces on what it sends one device |

YAML twin, in `sources.yaml` or its own `type: Datasets` file, and a code supplier
(`OfflineDatasetSupplier`), like every other authored kind (YAML > code > annotations).

### 4.2 The port

```java
public interface SyncSource<T> {
  /** Changes visible to this caller since `cursor` (null = everything). Down/Both. */
  SyncPage<T> pull(String cursor, int limit, HttpRequest rq);

  /** Apply one change made on a device. Up/Both. */
  PushResult push(RecordChange<T> change, HttpRequest rq);
}

record SyncPage<T>(List<T> upserts, List<String> deletedKeys, String nextCursor,
                   boolean more, boolean resetRequired) {}
record RecordChange<T>(String key, Op op /* CREATE, UPDATE, DELETE */, T record,
                       Map<String,Object> changedFields, Object baseVersion,
                       Instant madeAt, String changeId) {}
sealed interface PushResult permits Accepted, Rejected, Conflict {}
record Accepted(Object newVersion, T stored) …                         // the device's UUID is the key
record Rejected(String message, Map<String,String> fieldErrors) …      // validation / business no
record Conflict(T current, Object currentVersion) …                    // someone changed it
```

- **The cursor is opaque** to Mateu (a timestamp, a change sequence, a version vector — the app's
  choice). `resetRequired` tells the device to drop its copy and pull everything again (cursor
  expired, scope changed, schema changed).
- **Deletes need tombstones** on the server side to be pulled incrementally; an app without them
  answers full pages and Mateu diffs (see the default adapter).
- **Default adapter `CrudStoreSyncSource`**: over any `CrudStore<T>` — pull = `findAll()` as one full
  page (fine for reference data up to a few thousand rows; the device replaces its copy), push =
  `save`/`deleteAllById` with the `@Version` check. Zero code for the simple case; real apps
  override `pull` for deltas.

### 4.3 Who sees what

`pull` is called with the caller's identity (the same `IdentityResolver` as every request), so the
app returns only that person's records (their work orders, their region's customers). On top, Mateu
applies `FieldAccess` may-read to every record before it leaves (`@EyesOnly` fields never reach the
phone), exactly as a listing row.

`push` runs through the same checks as an online save: `CrudWriteGate`, `ClientWritableFields`
(a device cannot write a field the caller could not edit), bean validation
(`ServerConstraintCheck`), then the app's `push`.

### 4.4 Offline-capable screens

A screen is offline-capable when the author binds it to a dataset:

```java
@UI("/work-orders")
@Offline(dataset = "work-orders")
public class WorkOrders extends AutoCrud<WorkOrder> { … }
```

or in YAML a listing/form whose source is the dataset (`source: { dataset: work-orders }`).

Phase 1 covers what the client can run alone:

- **AutoCrud / capability listings** (`Listing` + `Navigable`/`Editable`/`Creatable`/`Deletable`):
  listing, search, filters, sort, paging, open record, create, edit, delete.
- **YAML pages** (definition-only, already expanded in the browser/app by the expander) whose sources
  are datasets.

Anything else keeps today's behaviour (snapshots + queue).

For these screens the server ships an **offline pack** while online: the listing structure, the
create form and the edit/view form as TEMPLATES (structure without a record's values — the client
binds a local record into the state), the filters, the validation rules, which actions exist and
which of them can run offline. It is versioned with `X-Mateu-Build`, so a new deployment refreshes it.

Locally, the app answers the actions the server would have answered:

| Action | Offline answer |
| --- | --- |
| `search` (+ filters, sort, page) | query the local copy, same semantics as `CrudStore.find` |
| open `/:id`, `/:id/edit` | the template + the local record |
| `/new` + `create` | the template; a new record with a client id; a CREATE in the log |
| `save` | validation, then an UPDATE (changed fields + base version) in the log |
| `delete` | tombstone locally + DELETE in the log |
| any other action | "Needs a connection", or queued if `offline = QUEUE` |

**The search semantics must be identical** to `CrudStore.find`'s default (words, contains for
strings, equality for the rest, ranges/IN criteria). That logic becomes a pure TS module in
`libs/mateu` (so web/desktop reuse it) held to a new conformance corpus
`conformance/client/offline-search.json` generated by the Java reference — the same pattern as
`expressions.json`.

### 4.5 Ids of records created offline

The client generates the key as a **UUID v7** (sortable, collision-free) and **the server keeps it**
(decided 2026-11-29): a dataset whose records can be created offline must use a UUID key, nothing is
ever renumbered, and the device never has to rewrite later log entries or child foreign keys. A
dataset with a server-assigned key (sequence, natural code) is accepted as `DOWN` or edit-only `BOTH`
but cannot create offline — Mateu says so at startup (one WARN naming the dataset) instead of failing
on the first push. Mapping temporary keys stays out unless a real app needs it.

## 5. On the device

### 5.1 Storage

The keychain (today's queue storage) holds ~2 KB per value: fine for a queue of requests, wrong for
thousands of records. Datasets go to **SQLite** (`expo-sqlite`, encrypted with **SQLCipher**, which
expo-sqlite supports through its config plugin). The database key is random, kept in the keychain
(`WHEN_UNLOCKED_THIS_DEVICE_ONLY`), never leaves the device.

- **One database per UI and owner** (same owner rule as the queue: iss + sub + tenant). Another person
  signing in on the same phone never sees the first one's data.
- Records stored as JSON per row + an index table for the filterable/sortable fields the pack names
  (so search does not scan JSON on 20 000 rows).
- Each local record keeps its **base** (the server version it was edited from) next to its current
  value: needed for field-level merge and for "what did I change".

### 5.2 The change log

One ordered log per UI + owner, in the same database:
`{seq, changeId, kind: change|action, dataset, key, op, changedFields, baseVersion, madeAt, status}`.
Today's action queue becomes the `action` entries of this log (migration: read the keychain queue
once, move it, keep the generational/recovery guarantees — a log that cannot be read is `damaged`,
never empty).

Several edits of the same record before a sync are **coalesced** into one change (fewer conflicts,
less traffic), but never across an `action` entry that might depend on the intermediate state.

### 5.3 The sync cycle

Triggered by: connectivity back, app to foreground, opening the UI, "Sync now", and best-effort
background fetch (`expo-background-task`; iOS decides when). **Built 2026-12-02**: every open
session also syncs every `PERIODIC_SYNC_MS` (15 min; `OfflineSessionPorts.periodicSyncMs`, Kotlin
`Ports.periodicSyncMs`; offline at that moment → the next period), and RN registers the task
`mateu-offline-sync` (`src/offline/backgroundSync.ts`, minimumInterval 15 min) that syncs the sessions
the app holds in memory (`backgroundSyncCore.ts`, 25 s budget) — a killed app syncs nothing until opened.

1. **Push first**, in log order, one change at a time (as the queue does today), each with its
   `changeId` as `Idempotency-Key`. Results:
   - `Accepted` → mark done, adopt new version / server key, drop the base.
   - `Rejected` → the log **stops** at it (what follows may depend on it), shown to the user.
   - `Conflict` → resolved by the dataset's policy (§6); `ASK` stops the log there too.
   - transport failure / busy → retry later (today's backoff: 30 s doubling to 10 min).
2. **Then pull** each Down/Both dataset from its cursor, page by page; upserts and deletes applied in
   one transaction per page; a record with a pending local change is not overwritten (it becomes a
   conflict candidate only if its server version moved).
3. Record `lastSyncedAt` per dataset.

Pushing first means the pull already reflects our changes, and a refused change never hides the
server's newer value.

## 6. Conflicts (Both datasets)

A conflict = the record's server version is not the base the device edited.

| Policy | What happens |
| --- | --- |
| `SERVER_WINS` | the local change is dropped, the user is told ("Order 123 was changed by someone else; your change was not applied") |
| `CLIENT_WINS` | the change is re-sent forcing the current version (the `_forceOverwrite` path that exists) |
| `MERGE_FIELDS` | three-way merge per field (base / mine / theirs): fields only one side changed are merged automatically; a field both changed falls back to `ASK` |
| `ASK` (default) | the change waits in "Needs your decision"; the user opens it in a **`RecordMerge`** screen (mine vs theirs per field, the component exists) and the result is pushed as a new change on the current version |

The server may also answer a conflict itself (its `push` can merge and return `Accepted`): the policy
only applies to what comes back as `Conflict`.

## 7. What the user sees

- An **offline banner** (exists) plus, per offline screen, "Offline — data from 2 h ago".
- A **sync indicator** in the app bar: synced · syncing · N pending · N need attention.
- A **Sync screen** (replaces today's outbox list): pending changes in order, refused ones with the
  server's message (Try again / Edit / Discard), conflicts (Resolve → RecordMerge), last sync per
  dataset, "Sync now".
- Records changed locally carry a small "not synced" mark in listings and forms.
- Buttons that need the server are disabled offline with the reason (accessible name included).
- Hub row: "N changes pending" (exists) + "N need attention".
- First use: an offline screen that has never been synced says so ("Connect once to download the
  data") instead of showing an empty list.

## 8. Security

- Data at rest: SQLCipher, key in the keychain bound to this device and to unlock state.
- Scope: only what `pull` returns for the caller, minus unreadable fields; `maxRecords` per dataset.
- **Sign-out**: the database is kept but locked (same rule as the queue: suspended until the same
  person signs in), because pending work must not be lost; the author can choose `wipeOnSignOut`
  for sensitive datasets (then pending changes block sign-out with a warning).
- **Revocation**: a pull answering 403 for a dataset, or a manifest no longer listing it, wipes that
  dataset's copy (pending changes of it are kept for the user to see, not sent).
- **Remove the UI** from the hub list → its databases are deleted.
- The server re-checks every push (§4.3); a modified app can only send what the caller could have
  saved online.
- Logs never contain record values (same rule as presence/agent tools: ids and counts only).

## 9. Wire

Reserved app-level actions on the existing `/mateu/v3/sync` endpoint (exempt from menu resolution in
`ActionInstanceCreator.isAppLevelAction`, like `_presence`), no new HTTP endpoint:

| Action | Request | Answer (`appData`) |
| --- | --- | --- |
| `_offline-manifest` | — | datasets the caller may hold (name, direction, key, policy, keepFor, schema hash) + offline-capable routes |
| `_offline-pack` | `{route}` | the pack of §4.4 |
| `_offline-pull` | `{dataset, cursor, limit}` | `{upserts, deletedKeys, nextCursor, more, resetRequired}` |
| `_offline-push` | `{dataset, change}` + `Idempotency-Key` | `{result: accepted|rejected|conflict, …}` |

New wire members (generated schema, `WireSchemaTest`): `AppDto.offline` (has datasets), `ActionDto`
offline flag already exists. The manifest's `mateuVersion`/compat rule covers old apps (an app that
does not know datasets ignores them and keeps working online).

## 10. Implementation plan

| Phase | Content | Where |
| --- | --- | --- |
| 0 | This doc reviewed; answers to §12 (done 2026-11-29); the contract in `protocol.md` | — |
| 1 | uidl: `@OfflineDataset`, `SyncSource`, records, `@Offline`; core: registry, the four actions, gates, `CrudStoreSyncSource`; `MateuTest` support (simulate a device: pull, push, conflict) | Java |
| 2 | `libs/mateu`: pure offline search (+ corpus), change log logic, three-way merge — no storage | TS shared |
| 3 | RN: SQLCipher store, log migration from the keychain queue, sync engine, local answers for crud actions, pack cache | RN |
| 4 | RN UX: indicator, Sync screen, conflicts via RecordMerge, stale marks; docs `native/offline-operation.md`; demo (technician work orders: Down products, Both orders, Up inspections with photos) | RN + docs |
| 5 | Files in Up datasets (photos): stored in the app's documents dir, uploaded at sync time through `FileStorage` (a fresh ticket per sync — today's 8 h tickets would expire offline) | all |
| 6 | .NET + Python ports (corpus `conformance/offline/sync.json` like the MCP ones) | ports |
| 7 | Web and desktop, once the phone version has run in the field (§10.1) | web, IntelliJ |

All `@Experimental` until a real app has run it in the field.

### 10.1 Web and desktop (after the phone)

**Status (2026-12-01): the web part is built** for the Vaadin renderer (`libs/mateu/src/mateu/ui/infra/offline/web/`,
docs `deploy/offline-on-the-web.md`, probe `e2e/web-offline-probe.mjs`). Decisions taken while building it:
- The device layer moved from React Native into `libs/mateu/infra/offline` (SqliteOfflineStore, OfflineDatabases,
  OfflineSession, offlineTexts, local files); RN re-exports it. The store gained an optional `StoreCodec` (the
  web's encryption) — with none it writes exactly what it did.
- SQLite-wasm runs the `opfs-sahpool` VFS (no COOP/COEP). Its files are open in one tab at a time, so the worker
  takes a Web Lock per burst of work (kept across a transaction, released after 150 ms idle: connections closed,
  VFS paused) — every tab shares the one database.
- Fallback = the engine's in-memory store as a sealed IndexedDB snapshot, and then ONE tab per UI (a Web Lock):
  per-tab snapshots would diverge.
- Encryption: AES-GCM per value + HMAC-SHA-256 for index values (equality still works), non-extractable keys in
  IndexedDB. Owner = the id token / JWT Bearer `iss`+`sub`+tenant, `anonymous` without sign-in, NONE (online
  only) for a session the page cannot name (cookie / opaque token).
- The web's crud reaches its screens through a MEDIATOR (and sends record actions from it at the crud's route):
  the client keeps the mediator's online answer per crud (structure + routing state, no record values) and the
  last app shell, and rebuilds the record route from the mediator's `_route` / the record key.
- The existing PWA service worker (network-first, `?v=` per build, never the API) is reused as it is; the client
  hands it the lazy chunk, the SQL worker and the `.wasm` (`mateu-pwa-warm`). It is registered for every app, as
  before (not only offline-capable ones).
- Not yet: the React-based previews (Primer, UI5, SLDS run the RN core — `MateuViewController.viaOffline` is there,
  the web storage + their UI are not wired), Redwood, desktop.

The server side (phases 1, 6) is already client-neutral: the four actions, the gates and the corpora
do not know who calls them. What each client adds is storage, the sync trigger and the UX.

| | Web (Vaadin, Primer, UI5, SLDS — all on `libs/mateu`) | Desktop (IntelliJ plugin, Kotlin/Swing) |
| --- | --- | --- |
| Engine | the SAME `libs/mateu` modules as the phone (phase 2 puts them there on purpose) | a Kotlin port, held to the same corpora (`offline-search.json`, `sync.json`), as IntelliJ already does for expressions and hub links |
| Storage | **SQLite compiled to WebAssembly** (official `sqlite-wasm`) on the Origin Private File System, in a worker — the same schema and queries as the phone; IndexedDB only as a fallback | SQLite via JDBC (`sqlite-jdbc`) in the app's config dir, key in PasswordSafe |
| Encryption at rest | weaker than the phone: a non-extractable WebCrypto key in IndexedDB encrypts each record's JSON; the docs must say a shared computer is not a safe place for offline data | SQLCipher build of sqlite-jdbc, or record-level AES with the PasswordSafe key |
| App shell offline | a **service worker** caches the renderer's assets and the offline packs, so the page itself opens without network (today it does not) | the app is installed; nothing to add |
| Trigger | `online` event + our own reachability (`connectivity.ts`), tab focus; only the LEADER tab syncs (the leader election `liveUpdates.ts` already has), other tabs see changes through a BroadcastChannel | connectivity polling + window focus |
| Owner isolation | one database per origin + UI + owner, as on the phone | same, per hub entry |
| UX | the same Sync screen and marks, as web components in `libs/mateu` | Swing equivalents (tool window "Sync") |

Order: web first (it reuses the engine as is; only storage and the service worker are new), desktop
after.

## 10.2 Where WebAssembly helps (and where it does not)

- **Yes — local storage on the web.** SQLite in WebAssembly gives the browser the same database the
  phone has: one schema, one set of queries and index rules, and real SQL for search/filter/sort
  instead of re-implementing them over IndexedDB. This is the concrete, low-risk use, and it is in
  §10.1.
- **Maybe later — running the app's own Java logic offline.** Compiling server code to WebAssembly
  (GraalVM's Wasm backend, TeaVM, CheerpJ) could let a custom `@Action` run on the device, which is
  the limit of phase 1 (§4.4, question 4). But that code calls the app's database, services and
  container, none of which exist on the device; it would only work for pure functions (a price
  calculation, a validation rule), it makes the bundle much heavier, and it does not help React
  Native (no Wasm runtime worth relying on in Hermes). Not part of this plan; worth a spike only if a
  real app needs offline business rules beyond validation.
- **No — for the renderers or the sync engine itself.** The engine is small, pure TS; Wasm would add
  a build step and gain nothing measurable.

## 11. Testing

- Java: `OfflineSyncSyncTest` (pull scope, field stripping, push gates, idempotent replay, conflict,
  id mapping, revocation).
- Corpora: `offline-search.json` (Java reference → TS, later .NET/Python), `offline/sync.json`
  (protocol scenarios run by the three backends).
- RN: unit tests on the engine with a fake server (ordering, coalescing, stop-at-refusal, reset,
  owner isolation, damaged log), the store tests on expo-sqlite in Jest's node env via a fake.
- E2E: Expo web against a SUT, cutting the network with Playwright (create/edit offline, reconnect,
  conflict made from another session).

## 12. Decisions (owner, 2026-11-29)

1. **Server ids**: records created on the device carry a UUID v7 the server keeps (§4.5). No
   temporary-key mapping in the first version.
2. **Default conflict policy**: `ASK` — the user decides in a `RecordMerge` screen (§6). Authors opt
   into `MERGE_FIELDS`, `SERVER_WINS` or `CLIENT_WINS` per dataset.
3. **Sign-out**: the data is kept **locked** until the same person signs in again (§8);
   `wipeOnSignOut` stays an opt-in per dataset.
4. **Custom Java screens**: phase 1's scope (AutoCrud, capability listings, YAML pages) is enough;
   custom forms show "Needs a connection" or queue `offline = QUEUE` actions as today.
5. **Reference use case**: technician work orders — products `DOWN`, work orders `BOTH`, inspections
   with photos `UP` (demo in phase 4).
