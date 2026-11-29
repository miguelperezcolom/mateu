# Offline sync — the contract every piece implements

Companion of `offline-sync.md` (the why). This file is the WHAT, shared by the Java reference, the
shared TS engine (`libs/mateu`), the React Native client and the .NET/Python ports. When a piece
needs to deviate, change this file in the same commit.

All of it is `@Experimental`.

## 1. Authoring (Java)

Package `io.mateu.uidl.offline` (uidl):

```java
@Target({TYPE, ANNOTATION_TYPE}) @Retention(RUNTIME) @Documented
public @interface OfflineDataset {
  String name();
  SyncDirection direction();                       // DOWN, UP, BOTH
  String key() default "";                         // "" = @PrimaryKey, else field "id"
  ConflictPolicy conflicts() default ConflictPolicy.ASK;  // SERVER_WINS, CLIENT_WINS, MERGE_FIELDS, ASK
  String keepFor() default "";                     // ISO-8601 duration or "7d"/"12h"; "" = no limit
  boolean refuseStale() default false;
  boolean keepAfterPush() default false;           // UP only
  boolean wipeOnSignOut() default false;
  int maxRecords() default 10000;
  String[] fileFields() default {};                // UP/BOTH: String fields holding mateu-file: values (phase 5)
  Preload preload() default Preload.ALWAYS;        // ALWAYS, WIFI_ONLY, ON_DEMAND
}

public interface SyncSource<T> {
  Class<T> type();
  SyncPage<T> pull(String cursor, int limit, HttpRequest rq);      // DOWN/BOTH
  PushResult push(RecordChange<T> change, HttpRequest rq);         // UP/BOTH
}
record SyncPage<T>(List<T> upserts, List<String> deletedKeys, String nextCursor,
                   boolean more, boolean resetRequired) {}
enum ChangeOp { CREATE, UPDATE, DELETE }
record RecordChange<T>(String key, ChangeOp op, T record, Map<String,Object> changedFields,
                       Object baseVersion, Instant madeAt, String changeId) {}
sealed interface PushResult permits PushResult.Accepted, PushResult.Rejected, PushResult.Conflict
  record Accepted(Object newVersion, Object stored)
  record Rejected(String message, Map<String,String> fieldErrors)
  record Conflict(Object current, Object currentVersion)

@Target({TYPE, ANNOTATION_TYPE}) public @interface Offline { String dataset(); }   // on a crud / listing / @UI
interface OfflineDatasetSupplier { List<OfflineDatasetDefinition> datasets(); }    // code-authored
```

`CrudStoreSyncSource<T>` (uidl or core): adapter over a `CrudStore<T>` — pull = one full page
(`findAll()`, `resetRequired=true` when cursor is null… i.e. the device REPLACES its copy each time,
cursor = a hash of the content so an unchanged set answers `upserts: []`, `more: false`); push =
save/deleteAllById with the `@Version` check (`OptimisticLock`).

A dataset whose direction is UP or BOTH and whose key is NOT a `String`/`UUID` field → one WARN at
startup ("dataset X cannot create records offline: its key is not a UUID") and its pack says
`canCreateOffline: false`.

### What gets downloaded ahead of time

The declaration IS the preload list: every dataset the caller may hold (manifest) is downloaded by
the device on its first online open of the UI and kept fresh at every sync; every `@Offline` route's
pack (screen templates) is cached at the same moment. Nothing else is preloaded.

- `@OfflineDataset(preload = Preload.ALWAYS | WIFI_ONLY | ON_DEMAND)` (default `ALWAYS`).
  `WIFI_ONLY` waits for an unmetered network (big catalogues, product images); `ON_DEMAND` is
  downloaded the first time one of its screens is opened online (rarely used reference data).
- **Coverage check at startup** (one WARN per gap, never a failure): an `@Offline` screen whose
  lookups, options sources (`@Lookup`, `OptionsSupplier`, `optionsSource` refs) or row routes point
  at data that no dataset covers — offline that select would be empty. Declare the referenced type
  as a `DOWN` dataset (`@OfflineDataset(for = Customer.class)` on its SyncSource) and the lookup is
  answered locally: the pack names, per field, the dataset that answers it
  (`lookups: {customerId: "customers"}`).
- Manifest per dataset gains `preload` and an `estimatedRecords` hint (from the last pull, or the
  app's optional `SyncSource.estimate(rq)`), so the device can show "Ready for offline · 1 234
  records" or "Download for offline (Wi-Fi)" in the hub row and the Sync screen.

### The offline manifest of an app — one list, authored (phase 1, not optional)

What an app takes offline is written in ONE place, readable at a glance and reviewable in a PR:
`specs/ui/offline.yaml` (`type: Offline`, a new kind in `specs-schema.json`, like `routes.yaml`):

```yaml
type: Offline
datasets:
  - name: products        # what to download / upload, and how
    direction: down
    source: productsSync  # SyncSource bean name, or a CrudStore-backed crud class
    preload: wifiOnly
  - name: work-orders
    direction: both
    source: io.example.WorkOrders
    conflicts: ask
    keepFor: 7d
  - name: inspections
    direction: up
    source: io.example.Inspections
    fileFields: [photo]
screens:                  # which routes work without connection
  - route: /work-orders
    dataset: work-orders
  - route: /products
    dataset: products
  - route: /inspections
    dataset: inspections
```

**It belongs to the APP (the mount), not to screens.** `offline.yaml` carries `mount: /field` (the
`type: UI` mount or `@UI` class it serves; may be omitted when the project has one mount). Its code
twin is on the app class itself:

```java
@UI("/field")
public class FieldApp implements OfflineManifestSupplier {
  public OfflineManifest offline() {
    return OfflineManifest.builder()
        .dataset(Dataset.down("products", ProductsSync.class).preload(Preload.WIFI_ONLY))
        .dataset(Dataset.both("work-orders", WorkOrders.class).keepFor("7d"))
        .dataset(Dataset.up("inspections", Inspections.class).fileFields("photo"))
        .screen("/work-orders", "work-orders")
        .screen("/products", "products")
        .screen("/inspections", "inspections")
        .build();
  }
}
```

`_offline-manifest` answers the manifest of the app the request is aimed at; datasets of another
mount never travel. `@OfflineDataset`/`@Offline` on individual classes remain a shorthand that joins
the manifest of the app whose menu/routes reach them.

Same two-producers rule as routes and sources: this file is the AUTHORED half and wins;
`@OfflineDataset`/`@Offline` annotations and `OfflineDatasetSupplier` beans are the derived/code
halves merged under it (YAML > code > annotations). `_offline-manifest` is the RESOLVED list for the
caller, so the device always downloads exactly what the list says and nothing else. The startup
check (lookup coverage, non-UUID keys) reports against this resolved list, naming the file entry.
.NET/Python read the same file.

## 2. Wire — reserved app-level actions on `POST …/mateu/v3/sync/{route}`

Like `_presence`: exempt in `ActionInstanceCreator.isAppLevelAction`, answered by one
`OfflineActionRunner`. Request parameters in `RunActionRqDto.parameters`; answer in the FIRST
fragment's `data` under the key named below (same shape as `_notifications-list`).

### `_offline-manifest` → `data._offline_manifest`
```json
{ "datasets": [ { "name": "work-orders", "direction": "both", "key": "id",
                  "conflicts": "ask", "keepForSeconds": 604800, "refuseStale": false,
                  "keepAfterPush": false, "wipeOnSignOut": false, "maxRecords": 10000,
                  "canCreateOffline": true, "fileFields": [], "schema": "<sha256 of field names+types>" } ],
  "routes": [ { "route": "/work-orders", "dataset": "work-orders" } ] }
```
Only the datasets the caller may hold (a dataset whose `pull` would be refused — class `@EyesOnly` on
the SyncSource — is left out). Directions/policies lower-case on the wire.

### `_offline-pack {route}` → `data._offline_pack`
```json
{ "route": "/work-orders", "dataset": "work-orders", "build": "<X-Mateu-Build>",
  "list":  <UIIncrementDto the server answers for a load of {route}, rows left out>,
  "view":  <UIIncrementDto for {route}/{TEMPLATE_ID}>  or null,
  "edit":  <UIIncrementDto for {route}/{TEMPLATE_ID}/edit> or null,
  "create": <UIIncrementDto for {route}/new> or null,
  "templateId": "__mateu_offline_record__",
  "searchable": ["title","customer"], "filters": [ <FormFieldDto>… ],
  "offlineActions": ["search","create","save","delete","cancel-edit","cancel-new","edit","view","new"],
  "indexFields": ["status","dueDate"] }
```
The templates are produced by running the SAME mapping as an online load against a record whose
fields are null and whose id is `templateId`; the client binds a local record by replacing the state
(fragment `state`) — no value of any real record is in a template.

### `_offline-pull {dataset, cursor, limit}` → `data._offline_pull`
```json
{ "upserts": [ {…record as the listing row map, FieldAccess-filtered…} ],
  "deletedKeys": ["…"], "nextCursor": "…", "more": false, "resetRequired": false,
  "versionField": "version" | null }
```
`limit` defaults to 500, capped at `mateu.offline.max-page-size` (1000). Upserts beyond the
dataset's `maxRecords` in total → the server stops with `more: false` and logs one WARN.
Records are serialized exactly as a listing row (`DataMapper`/`FieldAccess.forRead`), so `@EyesOnly`
fields never leave.

### `_offline-push {dataset, change}` (+ header `Idempotency-Key: <changeId>`) → `data._offline_push`
`change` = `{ key, op: "create"|"update"|"delete", record, changedFields, baseVersion, madeAt, changeId }`
```json
{ "result": "accepted", "newVersion": 3, "stored": {…row map…} }
{ "result": "rejected", "message": "…", "fieldErrors": { "title": "Required" } }
{ "result": "conflict", "current": {…row map…}, "currentVersion": 4 }
```
Before calling the app's `push`, the server applies: dataset direction (DOWN refuses every push →
403), `CrudWriteGate` for the bound crud if any (create/update/delete allowed?), `ClientWritableFields`
(fields the caller could not write are dropped from `record`/`changedFields`), `ServerConstraintCheck`
(→ `rejected` with field errors, never calling the app), and the idempotency table (a replayed
changeId answers the remembered result). Values are never logged; ids and counts only.

### Wire members
`AppDto.offline: boolean` (true when the app has at least one dataset the caller may hold). Generated
`wire-schema.json` regenerated.

## 3. Search semantics (offline must equal online)

`conformance/client/offline-search.json`, generated by the Java reference test
(`OfflineSearchCorpusTest`, `-Doffline.corpus.write=true`) from `CrudStore.find`'s default:

```json
{ "cases": [ { "name": "words in any order",
               "fields": { "title": "string", "priority": "integer", "status": "enum", "due": "date" },
               "records": [ { "id": "a", "title": "Fix pump", … } ],
               "searchText": "pump fix",
               "filters": { "status": "OPEN" },
               "criteria": [ { "field": "due", "operator": "between", "values": ["2026-01-01","2026-01-31"] } ],
               "sort": [ { "field": "priority", "direction": "descending" } ],
               "page": 0, "size": 10,
               "expected": { "keys": ["a"], "total": 1 } } ] }
```
Rules (from the Java default): every whitespace word of searchText contained (case-insensitive) in the
record's searchable text (`SearchableText.searchableText()` else the concatenated `toString` of
fields — the corpus fixes the searchable text as the space-joined values of `searchable` fields);
string filters = case-insensitive contains, others equality, blank/absent = not set; criteria
between/gte/lte/in; sort stable, nulls first ascending as Java's comparator does; numbers compared
numerically. The TS implementation in `libs/mateu/src/infra/offline/offlineSearch.ts` must pass every case.

## 4. The shared engine (`libs/mateu/src/infra/offline/`, pure TS, no storage, no DOM)

- `offlineSearch.ts` — §3.
- `changeLog.ts` — entries `{seq, changeId (uuid v7), kind: 'change'|'action', dataset, key, op,
  record, changedFields, baseVersion, madeAt, status: 'pending'|'sending'|'rejected'|'conflict'|'done',
  error?, conflict?}`; `append`, coalescing (update after create → create with the merged record;
  update after update → merged changedFields, first baseVersion kept; delete after create → both
  dropped; delete after update → delete; never across an `action` entry for the same key… simplest:
  never coalesce across ANY action entry), `nextToSend` (head pending; blocked by a rejected/conflict
  head), `apply result`.
- `merge.ts` — three-way merge per field: `{merged, conflicts: [field…]}` from base/mine/theirs.
- `syncEngine.ts` — `runSync(ports)` with ports `{store, transport, clock, onProgress}`: push in
  order (stop at rejected / conflict(ask)); policies SERVER_WINS/CLIENT_WINS(_forceOverwrite param)/
  MERGE_FIELDS(auto when no field conflict else ask); then pull every DOWN/BOTH dataset page by page
  (a record with a pending local change is kept, flagged `serverChanged` if its version moved);
  resetRequired → replace; 403 on a dataset → wipe its records, keep its log entries `blocked`.
- `uuidv7.ts`, `localAnswers.ts` — given a pack + a store query result, build the UIIncrementDto
  the server would have sent for search / view / edit / new, and the change for save/create/delete.
- `OfflineStore` interface the platforms implement: `getRecords(dataset, query)`, `put/delete`,
  `transaction`, `cursor get/set`, `log read/write`, `meta (lastSyncedAt)`.
Tests with an in-memory store + fake transport (vitest).

## 5. React Native

SQLite via `expo-sqlite` (SQLCipher via its config plugin `useSQLCipher: true`; key random, in
SecureStore `WHEN_UNLOCKED_THIS_DEVICE_ONLY`), one DB file per UI id + owner (`outboxOwner`).
Tables: `records(dataset, key, json, base_json, version, local_status, PRIMARY KEY(dataset,key))`,
`idx(dataset, key, field, value)`, `log(...)`, `meta(k, v)`. Migrates today's keychain queue into the
log once (keeping damaged/recovered semantics). Hooks into `MateuViewController`: when the route is
offline-capable AND (offline OR the dataset is fresh and policy local-first? — NO: online keeps
asking the server; local answers only when the request fails as offline/timeout or connectivity is
down). UX: app-bar sync indicator, Sync screen (replaces the outbox list), "not synced" marks,
stale marks, "Needs a connection" on other actions, conflicts → RecordMerge screen built locally.
Six chrome languages for every new text.
