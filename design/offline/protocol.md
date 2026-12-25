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
  Class<?>[] covers() default {};                  // record types / LookupOptionsSupplier classes whose lookups it answers
}

public interface SyncSource<T> {
  Class<T> type();
  SyncPage<T> pull(String cursor, int limit, HttpRequest rq);      // DOWN/BOTH
  PushOutcome push(RecordChange<T> change, HttpRequest rq);        // UP/BOTH
  Long estimate(HttpRequest rq);                                   // optional hint, default null
}
record SyncPage<T>(List<T> upserts, List<String> deletedKeys, String nextCursor,
                   boolean more, boolean resetRequired) {}
enum ChangeOp { CREATE, UPDATE, DELETE }
record RecordChange<T>(String key, ChangeOp op, T record, Map<String,Object> changedFields,
                       Object baseVersion, Instant madeAt, String changeId) {}
sealed interface PushOutcome permits PushOutcome.Accepted, PushOutcome.Rejected, PushOutcome.Conflict
  // named PushOutcome, not PushResult: io.mateu.uidl.push.PushResult (remote push) already exists
  record Accepted(Object newVersion, Object stored)
  record Rejected(String message, Map<String,String> fieldErrors)
  record Conflict(Object current, Object currentVersion)

@Target({TYPE, ANNOTATION_TYPE}) public @interface Offline { String dataset(); }   // on a crud / listing / @UI
interface OfflineDatasetSupplier { List<OfflineDatasetDefinition> datasets(); }    // code-authored
```

`CrudStoreSyncSource<T>` (core, `io.mateu.core.infra.offline` — it needs `ClientWritableFields` /
`OptimisticLock`, like `AutoCrud`): adapter over a `CrudStore<T>` — pull = one full page
(`findAll()`, `resetRequired=true` when cursor is null… i.e. the device REPLACES its copy each time,
cursor = a hash of the content so an unchanged set answers `upserts: []`, `more: false`); push =
save/deleteAllById with the `@Version` check: an update lays its `changedFields` over the STORED
record (what the caller could not write keeps the stored value) and stores version+1; a base
version older than the stored one → `conflict`; an update/delete of a key not stored → `rejected`
("This record no longer exists.") for an update, `accepted` for a delete (already gone); a create of
a stored key → `rejected` ("A record with this key already exists."). An AutoCrud class named as a
manifest `source` is served by a `CrudStoreSyncSource` over its `store()`.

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
  as a `DOWN` dataset that `covers` it (`@OfflineDataset(covers = CustomerLookup.class)` — the
  `@Lookup(search=…)` class or the record type; `for` is a Java keyword) and the lookup is answered
  locally: the pack names, per field, how
  (`lookups: {customerId: {dataset: "customers", labelField: "name", searchable: [...]}}`;
  labelField = the first of name/title/label/description, else the first String field that is not
  the key). Also checked: a `@RestOptions(source = X)` field, covered by the pulled dataset NAMED X
  (it appears in `lookups` the same way). Options an `OptionsSupplier` or an enum gives are rendered
  into the templates, so they need no dataset. Row routes are not checked yet.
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
the SyncSource — is left out). Enums on the wire (and in `offline.yaml`) are the constant in lower camel case: `down|up|both`,
`ask|serverWins|clientWins|mergeFields`, `always|wifiOnly|onDemand` (the YAML reader also takes the
Java names). Each entry also carries `preload`, `estimatedRecords` (`SyncSource.estimate`, else null)
and `versionField` (null without `@Version`). The resolved manifest is the APP's: precedence
offline.yaml (any `type: Offline` file whose `mount` is the app's or blank) > the app class's
`OfflineManifestSupplier` > `OfflineDatasetSupplier` beans > `@OfflineDataset` beans, by name; screens
by route (the derived ones = `@Offline` classes the app's `@Menu` reaches, `/<field>`). When the app
has an authored manifest (YAML or supplier), only its datasets plus the derived ones one of its
screens names travel. pull/push/pack are resolved against the same manifest (the app the request
targets): an unknown dataset, one of another app, one the caller may not hold, an UP pull and a DOWN
push are all a 403. A dataset whose source says nothing of who may hold it and whose lists are all closed to the caller
stays in the manifest: a pull is empty (once with `resetRequired`), a push is `rejected`, its pack and its upload tickets
are a 403. For a caller who is not signed in, that pull changes nothing (same cursor), and a push or a ticket refused for
who they are is a **401**, not `rejected`: the device keeps the change as it is and asks its user to sign in.
A dataset whose source says who may hold it is a 401 as well for that caller (pull, push, ticket), and the manifest that
leaves it out carries `"signedOut": true`: the device then keeps what it holds of the datasets it isn't told of, and
wipes nothing. The flag names none, and is absent for anybody signed in or when nothing is left out.

### `_offline-pack {route}` → `data._offline_pack`
```json
{ "route": "/work-orders", "dataset": "work-orders", "build": "<X-Mateu-Build>",
  "list":  <UIIncrementDto that draws {route}, rows left out>,
  "view":  <UIIncrementDto for {route}/{TEMPLATE_ID}>  or null,
  "edit":  <UIIncrementDto for {route}/{TEMPLATE_ID}/edit> or null,
  "create": <UIIncrementDto for {route}/new> or null,
  "templateId": "__mateu_offline_record__",
  "searchable": ["title","customer"], "filters": [ <FormFieldDto>… ],
  "offlineActions": ["search","create","save","delete","cancel-edit","cancel-new","edit","view","new"],
  "indexFields": ["status","dueDate"] }
```
Each of list/view/edit/create is the answer that DRAWS the screen: the load of the route, following a
crud's MEDIATOR shell to the screen it opens (the renderer's next load: its homeRoute /
homeConsumedRoute / homeServerSideType with the shell's fragment state), at most 3 hops; null when the
load fails or answers an error. Also in the pack: `lookups` (above). `edit` is null for a DOWN dataset,
`create` too and for a dataset that cannot create offline or whose crud's write gates refuse it.
The templates are produced by running the SAME mapping as an online load against a record whose
fields are null and whose id is `templateId`; the client binds a local record by replacing the state
(fragment `state`) — no value of any real record is in a template.
`titleField` (optional): the field a record is titled by online — its `TitleSupplier.title()` /
`Named.name()` / own `toString()` returns exactly that field (found by the server with a marker
instance, `OfflineActionRunner.titleFieldOf`); absent when the title is anything else. A bound view
is titled by it, else by the first of title/name/label/description, else by the key — and its lookup
fields get the data the server lays beside a record (`<field>-label` + `<field>` as a one-option
page, `LookupFieldDataWriter`), labelled from the lookup's dataset on the device.

### `_offline-pull {dataset, cursor, limit}` → `data._offline_pull`
```json
{ "upserts": [ {…record as the listing row map, FieldAccess-filtered…} ],
  "deletedKeys": ["…"], "nextCursor": "…", "more": false, "resetRequired": false,
  "versionField": "version" | null }
```
`limit` defaults to 500, capped at `mateu.offline.max-page-size` (1000). A page whose upserts exceed the dataset's `maxRecords` is cut there (`more: false`, one WARN) — the
server cannot count across pages, so the ceiling is per page. Upserts beyond the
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
changeId answers the remembered result — the replay table is keyed by the `Idempotency-Key` HEADER,
which the device sets to the changeId; a validation refusal is not remembered, an accepted/rejected/
conflict answer is). A validation refusal is `{result: "rejected", message: "There are validation
errors", fieldErrors: {field: first message}}` (an `@Inline` nested field as `parent-child`).
Values are never logged; ids and counts only.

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
Optional per case: `searchable` (the fields whose space-joined values are the searchable text —
the Java test implements `SearchableText` with them; default every non-boolean field of `fields`),
`enums` (field → constants in DECLARATION order: Java compares enums by ordinal) and `key` (default
`id`; the Java fixture's key is always `id`). The inputs are curated in the file; every `expected`
is written by the Java test (42 cases; the 32 hand-written ones agreed with Java unchanged). Field
types: `string`, `integer`, `number`, `enum` (the one Java enum OPEN|REOPENED|CLOSED), `date`,
`boolean` (boxed) and `booleanPrimitive` / `integerPrimitive` (a Java `boolean` / `int`: a filter
equal to the primitive default — `false`, `0` — is NOT set, because Java's default filters compare
with a freshly built filters object; a boxed `false` IS set and never matches a null). The TS engine reads the same names (also
`numberPrimitive`); a pack's filters come as `FormFieldDto`s, whose `dataType` cannot say "primitive",
so the pack carries `fieldTypes: {field: "integerPrimitive"|"booleanPrimitive"|…}` — every field of
the dataset's record the caller may read, named string / integer / integerPrimitive / number /
numberPrimitive / boolean / booleanPrimitive / enum / date / dateTime / time / array / object (wins over the
type read off `filters`) — without it a live listing's untouched primitive filter (`false` / `0` in
the state) would filter offline where the server ignores it. Searchable
text: the values of the `searchable` fields as Java prints them (`3.0` for a number, `2` for an
integer), a NULL value contributes nothing (not the word "null"). Conformance:
`conformance/offline/sync.json` is the scripted protocol scenario (Java: `OfflineProtocolCorpusTest`,
`-Doffline.protocol.write=true`) the .NET/Python ports replay against the fixture it describes.

Rules (from the Java default, `CrudStore.find` / `compareValues`): every whitespace word of
searchText contained (case-insensitive) in the record's searchable text, values printed as Java
prints them (a `number` field's `3` is `3.0`); filters count only when set (not null/absent, not a
blank string — `false` IS a value): a `string` field by case-insensitive contains, other basic types
(integer/number/boolean/enum) by equality, temporal fields ignored (not basic values in Java);
criteria between/gte/lte/in, a null row value never matches, a null BOUND counts as greater than
everything (so `gte null` / `between [null, …]` match nothing); sort stable, field by field, **nulls
LAST ascending and FIRST descending** (Java's `compareValues` puts nulls last and the descending
comparator is `reversed()`), numbers numerically, strings by UTF-16 code unit (`Zeta` < `alpha`),
enums by ordinal, booleans false < true; page size ≤ 0 = everything, total = filtered count. The TS
implementation `libs/mateu/src/mateu/ui/infra/offline/offlineSearch.ts` passes every case
(`offlineSearch.conformance.test.ts`).

## 4. The shared engine (`libs/mateu/src/mateu/ui/infra/offline/`, pure TS, no storage, no DOM)

Portable by rule (`portable.test.ts`): runtime imports relative with `.ts`, aliases only in
`import type`, no parameter properties / runtime enums — React Native loads the folder as it is
(Metro + `node --test` type stripping). Exported from the lib index.

- `offlineSearch.ts` — §3.
- `changeLog.ts` — entries `{seq, changeId (uuid v7), kind: 'change'|'action', dataset, key, op,
  record, changedFields, baseVersion, madeAt (epoch ms; ISO on the wire), status:
  'pending'|'sending'|'rejected'|'conflict'|'blocked'|'done', attempts, forced?, error?, conflict?,
  action? (a queued request: route, actionId, state, parameters)}`. `appendChange` coalesces with the
  record's previous OPEN change: update after create → the create with the newer record; update after
  update → merged changedFields (later wins), first baseVersion kept; delete after create → both
  dropped; delete after update → delete with the update's baseVersion. Never across an action entry
  (any action after the earlier change), never INTO an entry that was ever sent (`attempts > 0`: a
  timed-out send may have landed, so its changeId keeps its body for every retry). With `base` (the
  record's, always given by `recordLocalChange`) a field set back to it leaves `changedFields` (`ignore`:
  the key, the version), and an update left with none leaves the log — the record is `clean` again —
  unless an EARLIER change of the record is still open: that one writes the undone value, so the later
  entry stays, and `applyAccepted` of the earlier one adds the field to it (`discardEntry` too when the
  discarded one was sent and never answered; otherwise the emptied entry goes with it). `nextToSend`: the
  head `pending`/`sending` entry; a `rejected`/`conflict` head blocks; `blocked` entries (dataset
  refused) are skipped — kept for the user, never sent. `applyAccepted` removes the entry and rebases
  the record's later changes on the answered version (and key). Plus `replaceEntry` (NEW changeId at
  the same place: merged/forced re-send, a resolution), `retryEntry`, `discardEntry`, `logCounts`.
- `merge.ts` — `merge3(base, mine, theirs, ignore)` → `{merged, conflicts, fromMine}` (a conflicted
  field keeps theirs), `changedFieldsBetween`.
- `syncEngine.ts` — `runSync(ports)`, ports `{store, transport, datasets, classify, clock?, newId?,
  onProgress?, pageSize?, unmetered?}`. `classify` is a port (web: `requestPolicy.classifyRequestFailure`;
  RN: its own) because requestPolicy imports the page notifier. Push in order: accepted → record adopts
  `stored`/`newVersion` (an UP dataset forgets it unless `keepAfterPush`); rejected → stop, record
  `rejected`; conflict → SERVER_WINS drops the record's local changes + `discarded` notice; CLIENT_WINS
  re-sends ONCE with `baseVersion = currentVersion` and a NEW changeId (no `_forceOverwrite` param —
  the server sees its current version and accepts; a second conflict → ASK); MERGE_FIELDS merges
  (base = the stored base) when no field collides, re-sent once as a new change, else ASK; ASK stops,
  record `conflict` with `serverRecord`. Transport failure: offline/timeout/server → `waiting`, entry
  back to pending with the same changeId, `retryAfterMs` 30 s doubling to 10 min (null when offline);
  401 → `signInNeeded`; 403 → wipe the dataset (records + cursor), its entries `blocked`, run goes
  on; other 4xx → rejected with the policy text. Pull every DOWN/BOTH dataset from its cursor, each
  page in one transaction (pending records kept, flagged `serverChanged` + `serverRecord` when the
  version — `versionField`, else the value — moved; deletedKeys likewise); `resetRequired` → delete
  every non-pending record first; a page that does not move the cursor ends the loop; 403 → wipe;
  `lastSyncedAt` per dataset in meta. **Preload**: `wifiOnly` datasets are pulled only when
  `ports.unmetered()` says so (absent = metered), `onDemand` only once `requestDataset(store, name)`
  (or `engine.requestDataset(name)`) asked for them — remembered in meta; `SyncResult.skipped` says
  which and why. `createSyncEngine` = one run at a time. `SyncResult {outcome
  synced|stopped|waiting|signInNeeded, pushed, pulled, stoppedAt, notices, skipped, retryAfterMs}`.
- `wireTransport.ts` — `createWireTransport(call, sendAction?)` over the §2 actions (`manifest`,
  `pack`, `pull`, `push` with `Idempotency-Key`); the servers' "Too many pending requests" answer is
  thrown as a 503 (wait), any other error message on a push = rejected.
- `localChanges.ts` — `recordLocalChange(ports, dataset, {op, key?, record?, changedFields?})`: store +
  log in one transaction (create makes a v7 key; update's changedFields vs the base; delete hides the
  record, or drops a never-sent one); `wipeOnSignOut`.
- `localAnswers.ts` — `offlineRouteOf` (list / `new` / `{key}` / `{key}/edit`), `answerLoad` (list
  as is; templates bound: every `templateId` string replaced by the key, the record laid over each
  fragment `state`), `answerSearch` (state → query like `FilterCriteriaBuilder`: `_from`/`_to` →
  between/gte/lte, enum list or comma string → in, a bare enum value = equality; rows with
  `_rowNumber` = position in the whole result, under `data[<crud id>].page`), `answerLookupSearch`
  (the pack's `lookups[field]` dataset searched with the same rules, answered like
  `SearchFieldActionRunner`: `data[<field>]` = a page of `{value: key, label}`; the label is the
  lookup's `labelField` else the first of name/title/label/description, else the key — the pack MAY
  give `lookups: {field: {dataset, labelField, searchable}}` instead of the bare name), `answersOffline`,
  `changeForSave`/`changeForCreate`/`changesForDelete` with `validateLocally` (the template's
  validations run by the sandboxed `expression.ts`; none declared → its `required` fields; texts from
  chromeTexts).
- `conflicts.ts` — `conflictRecordMerge(entry, local)` → a ClientSide `RecordMerge` (records `mine` /
  `theirs`, picks = what the merge would do, `mergeActionId: "_offline-resolve"`, parameters
  `{dataset, key, changeId}`); `resolveFromMerge(ports, params)` / `resolveConflict` turn the
  decision into a new pending change on `currentVersion`. The platform answers `_offline-resolve`
  locally (it never reaches a server).
- `OfflineStore` + `InMemoryOfflineStore` — `getRecord/getRecords(dataset, {equals?, includeDeleted?})`
  (`equals` = an index hint; the engine re-checks with offlineSearch), `putRecord/deleteRecord/
  clearDataset`, cursor get/set, log read/write, meta, `transaction` (rolls back on a throw).
  `StoredRecord {dataset, key, record, base, version, localStatus clean|pending|rejected|conflict,
  deleted?, serverChanged?, serverRecord?}`.
Tests with the in-memory store + a fake versioned server (vitest).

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

As built (`frontend/app/react-native/src/offline/`):
- `OfflineSession` (one per UI session and owner) stays dormant until an answer carries an App with
  `offline: true`; it then remembers the app (plain metadata) so the next open — offline too —
  resumes at once. Sync = `_offline-manifest` (datasets it no longer lists are wiped, their entries
  `blocked`), `_offline-pack` per manifest route (kept in the database), then the engine run; every
  request first re-checks the signed-in owner (another person → `signInNeeded`, nothing sent).
- The controller asks the server first; for a route a pack covers, a request failing as
  offline/timeout (or made while connectivity is known down) is answered by the session in the
  server's shape: list load = `pack.list` re-aimed at the initiator (`null_*` ids → `<initiator>_*`),
  the crud's `view/new/edit/cancel-*` = the `_route` flip + `PushStateToHistory` the server sends,
  `save/create/delete` = a local change + the same flip (+`MarkAsClean`), `search` / `search-<field>`
  from the engine; rows of records changed here carry `_mateuNotSynced`. The boot load (shell) is
  kept per route and answered from the database offline.
- Keys: database per UI + owner (`databases.ts`), SQLCipher raw key (`PRAGMA key = "x'…'"`) of 32
  random bytes in SecureStore `WHEN_UNLOCKED_THIS_DEVICE_ONLY`; a binary without expo-sqlite answers
  no database → offline off. Web build: no SQLCipher — localStorage copy, unencrypted (dev/demo).
- The keychain queue moves into the log on activation keeping each key as the changeId; a damaged
  queue is left untouched (shown). Queued `offline: "queue"` actions of an offline UI go to the log.
- Files (§6): a data URI in a `fileFields` field written offline is stored in the documents folder
  and replaced by `localFileRef(...)`; `createFilesPort` is the `OfflineFiles` port (a direct
  ticket asks `<uploadUrl>/target` first, like an online upload).

## 6. Files in UP/BOTH datasets (phase 5)

A field a dataset lists in `fileFields` (a `String` — or a list of strings — holding
`mateu-file:<id>?name=&type=&size=&url=`, the value an online upload commits; uploads contract
`design/uploads/file-uploads-contract.md`) is taken offline like this:

- **On the device** the field holds a LOCAL reference until it is synced:
  `mateu-local-file:<opaque id>?name=<name>&type=<media type>&size=<bytes>` (query percent-encoded,
  like `StoredFile.toValue`). The platform keeps the bytes (React Native: the app's documents dir) and
  only the platform can read them; the engine treats the reference as an opaque string.
- **Tickets are asked at sync time** — an upload ticket lives 8 h, a device may stay offline for days.
  New app-level action (exempt like the other four):

  `_offline-upload-ticket {dataset, field, count}` → `data._offline_upload_ticket`
  ```json
  { "uploadUrl": "/mateu/v3/upload", "ticket": "<signed>", "maxBytes": 104857600,
    "accept": "image/*", "direct": false }
  ```
  The ticket is the ordinary upload ticket (`UploadTickets`: HMAC, 8 h, bound to the CALLER, field id =
  the field name), issued for the field's store (`@FileUpload(storage)` on the record type's field,
  else the default store); `maxBytes` = the field's declared `maxBytes`, else the server default
  (`mateu.uploads.max-bytes`, 100 MB); `accept` = the field's `accept` or `""`; `direct` = the store
  issues pre-signed targets (the device asks `uploadUrl + "/target"` first, as online). `count` (default
  1) = files the device will send with it: more than 1 issues a MULTIPLE ticket (its share is
  `mateu.uploads.max-files-per-ticket`, 100), so one ticket serves every pending file of that field in
  the run. Refused with **403** when the dataset is unknown / not held by the caller / DOWN, or `field`
  is not one of its `fileFields`; answered with the error message **"Files cannot be uploaded here."**
  (an error message, the transport reads it as 404) when no `FileStorage` matches the field (none
  registered, the named store missing, or the field is `storage = INLINE`).
- **Push-side check**: before anything else touches a create/update, every value of a `fileFields`
  field in `record` and in `changedFields` must be null, `""` or a `mateu-file:` value (each element of
  a list too). Anything else — a `mateu-local-file:` reference, a data URI, a path — answers
  `{result: "rejected", message: "There are validation errors", fieldErrors: {<field>: "This file has
  not been uploaded."}}` and the source is never called. Not remembered by the idempotency table
  (like a validation refusal).

### The engine (`syncEngine.ts`)

New optional port `files: OfflineFiles`:
```ts
interface OfflineFiles {
  upload(localRef: string, ticket: UploadTicket): Promise<string>  // → the mateu-file: value
  release(localRef: string): Promise<void>                         // the bytes may be deleted
}
```
and `SyncTransport.uploadTicket?(dataset, field, count)`. Before sending a change of a dataset with
`fileFields`, for each such field whose value in `record`/`changedFields` is (or contains) a
`mateu-local-file:` reference:

1. a ticket for (dataset, field) — asked once per run and cached (`count` = the local references of
   that field still in the log);
2. `files.upload(localRef, ticket)` → the `mateu-file:` value;
3. the reference is replaced by it in `record` and `changedFields` of the entry, and the entry is
   WRITTEN BACK (same changeId: the body only gains the stored value) before the next upload — a retry
   after a failure never uploads a file twice; the local reference is remembered on the entry
   (`uploaded: {localRef: mateuFileValue}`) and the stored record gets the new value too;
4. then the push. After `accepted`, `files.release(localRef)` for every reference the entry
   uploaded — unless the dataset `keepAfterPush`, whose records keep showing the file (released when
   the record is replaced/deleted is the platform's concern).

Failures: an upload or ticket failure that the classifier calls offline/timeout/server → `waiting`
(entry back to pending, already-uploaded files kept in the entry); 401 → `signInNeeded`; a 413, 415,
403/404 on the ticket or the upload, or any other refusal → the change becomes `rejected` with
`fieldErrors: {<field>: <message>}` (413 "This file is too large.", 415 "This type of file is not
accepted.", else the failure's message). No `files` port or no `uploadTicket` on the transport and a
local reference to send → rejected with "Files cannot be uploaded from this device.". A ticket refusal
never wipes the dataset (unlike a 403 on push/pull).

## 7. YAML pages over REST sources (phase 1)

A definition-only YAML page (a `routes.yaml` entry with `layout:` and no `viewModel:`, the Star Wars
demo's shape) has no Java behind it: its Listing reads `rowsSource: {ref: X}`, its record page reads
the route's `data: Y`, its forms write with `actions: [{restAction: {source: {ref: Z}}}]` — every one
a call of a REST SOURCE from the catalogue (`sources.yaml`), made by the client (direct leg) or by the
server for it (`__restfetch__`, proxied leg). Offline, those calls are answered from a dataset.

### Binding: a dataset over REST sources (`rest:` in `offline.yaml`)

```yaml
type: Offline
datasets:
  - name: parts
    direction: both          # down | up | both, as any dataset
    key: id                  # default id
    rest:
      list: parts            # the collection: pulled by the SERVER, answered on the device
      record: part           # optional: one record, url with ${state.<key>}
      create: part-create    # optional (UP/BOTH): absent = no create offline
      update: part-update    # optional (UP/BOTH): absent = no edit offline
      delete: part-delete    # optional (UP/BOTH): absent = no delete offline
      searchable: [code, name, category]   # optional: the fields free text searches (default: every field)
screens:
  - route: /parts            # a YAML route: its pack is built like any other
    dataset: parts
```

Code twin: `OfflineManifest.Dataset.rest("parts", SyncDirection.BOTH, RestBinding.builder().list("parts")…build())`.
`source:` and `rest:` are alternatives (`rest:` wins when both are set). A REST dataset's records are
maps in the ENDPOINT's shape (what an item of `list` looks like), its key is `key` (default `id`), it has
no version field and `canCreateOffline` is `create != null` (the device makes a UUID v7 key; the
endpoint may assign another — the accepted answer's key wins, §4 `applyAccepted`). Every source name it
uses is a `sources.yaml` / `RestSourceCatalogSupplier` name; an unknown one → one WARN at startup and
the dataset is left out.

### Server (Java reference: `RestSourceSyncSource`, `io.mateu.core.infra.offline`)

- **pull** — the server calls `list` itself (the proxied leg's `RestSourceCalls`, so `${secret.X}`,
  headers and a relative url resolve as on `__restfetch__`, whatever the source's `proxy` flag) with the
  state `{page, size, searchText: "", sort: []}`, `size` = the dataset's `maxRecords` capped at 1000,
  page 0, 1, … while the entry's `totalPath` says more remain (no `totalPath`: one call); the items at
  the request's `itemsPath`. Answered like `CrudStoreSyncSource`: the whole set every time
  (`resetRequired: true`), cursor = a hash of it, an unchanged set answers `upserts: []`. An item without
  its key is skipped (one WARN). `estimate` = the last pull's count.
- **push** — create → `create` called with the state = the record (key included); update → `update`
  with the record (the device's whole record; `changedFields` laid over it); delete → `delete` with the
  record (or `{<key>: key}`). An answer that is an object is the stored record (laid over what was sent;
  its key wins), anything else (204, `{}`) means the record as sent. Outcomes: 2xx → `accepted`
  (`newVersion` null); 404 → `rejected` "This record no longer exists." (delete: `accepted`, already
  gone); another 4xx → `rejected` with what the service said (else "The service refused this change
  (HTTP n).") — field errors are not read; 5xx / no answer → the answer is the servers' busy refusal
  ("Too many pending requests") so the device keeps the change and retries later (§4 `waiting`). An op
  whose source is not declared → 403, like a DOWN push. No conflicts are detected (no version): last
  write wins; the gates are the dataset's direction and the declared ops.
- **manifest** entry gains `rest: {list, record, create, update, delete, searchable}` (null for other
  datasets), so the device knows which source names it answers.
- **pack** of a YAML route: the same four loads as a crud (§2), which for a YAML page return its
  STRUCTURE (the layout, seeded; a route `data:` is fetched later by the client's `__restdata__`), so no
  value of a record is in it; `view` / `edit` / `create` exist when the routes `{route}/:id`,
  `{route}/:id/edit`, `{route}/new` do. `offlineActions` = `search, view` + `new, create` (create
  declared) + `edit, save` (update) + `delete` (delete); `searchable` = the binding's `searchable`, else
  the listing's column ids.

### Client — the REST interceptor (`libs/mateu`, the hook every platform enables)

`fetchExternalJson` (web) and RN's `restFetch` both route a call of a catalogue source through ONE
registered interceptor, when there is one:

```ts
// libs/mateu/src/mateu/ui/infra/http/restInterceptor.ts
interface RestSourceCall {
  ref: string               // the catalogue name the surface declared
  method: string            // GET, POST, PUT, DELETE…
  url?: string              // resolved url (informative)
  state: Record<string, unknown>   // the state the templates were resolved with (row merged in for a bulk call)
  itemsPath?: string; totalPath?: string | null   // how the answer is read
  proxied: boolean          // the source is called through __restfetch__
  template?: { url?: string; body?: string }       // the source's templates (their ${state.x} names)
}
type RestSourceInterceptor = (call: RestSourceCall, online: () => Promise<unknown>) => Promise<unknown>
registerRestSourceInterceptor(fn | null)
interceptRestSource(call, online)   // = fn ? fn(call, online) : online()
```

`online()` is the call as it would have been made (the fetch, or the `__restfetch__` round trip on the
proxied leg); the interceptor decides. Web wires it in `fetchExternalJson` (every direct call: options,
rows, record loads, actions, bulk rows) and on the proxied legs of `mateu-table-crud` (rows) and
`mateu-component` (`__restdata__`, REST actions, bulk). React Native's `src/core/restFetch.ts` must call
`interceptRestSource` with the same `RestSourceCall` around its direct fetch AND its proxied
`__restfetch__` (the RN agent plugs it; nothing else changes on RN).

The engine's interceptor (`offline/restSources.ts`, pure, portable):
`createOfflineRestInterceptor({store, datasets, isOffline, classify, newId?, clock?})` — a call whose
`ref` is a role of a dataset (`restBindingsOf(datasets)`): when `isOffline()` → answered locally at
once; else `online()`, and when that fails as offline/timeout (`classify`, default: status 0 /
`TypeError` / timeout) → answered locally; any other failure (a 4xx) is rethrown. A ref no dataset
binds → `online()` untouched. Online answers are not cached (the sync pulls).

Local answers (`answerRestCall(ports, binding, call)`):
- **list** (GET): the dataset's non-deleted records searched with §3's rules; the query is read off the
  STATE the url was resolved with — `searchText`, `page`, `size`, `sort` (`[{fieldId|field, direction}]`)
  and, as filters, every OTHER `${state.x}` the source's url/body template names: `x_from`/`x_to` →
  between / gte / lte on `x`, a list value → `in`, else a plain filter (string contains, else equality);
  a blank value is unset. Field types come from the values (no pack types for a map). The answer has
  the endpoint's shape: rows at `itemsPath` (the array itself when blank) and, when the source has a
  `totalPath`, that page with the total there; without `totalPath` every matching record, unpaged (the
  listing then pages it itself, as online).
- **record** (GET): the record whose key is `state[key]` (null → the endpoint's 404, an
  `ExternalRestError(404)`-like error `{status: 404}`).
- **create / update / delete** (any method): a change in the log (`recordLocalChange`). Create: the
  record = the state's fields the create template names (`${state.x}` of url+body), else every state key
  not starting with `_` (minus `crud_selected_items`); the answer is the record with its new key (so a
  `resultPath` merges it and `successRoute: parts/${state.id}` lands on it). Update: key `state[key]`,
  the stored record laid over by the state's template fields (else the state keys the record has).
  Delete: key `state[key]` (a bulk delete calls once per row with the row merged into the state). An
  unknown key → `{status: 404}`.
- A **write while online** goes to the endpoint as always (online answers are the truth); only a failed
  or offline write becomes a change.

Other platforms of the same engine (desktop) enable it the same way.

### .NET / Python

Not implemented (gap): their `offline.yaml` readers ignore `rest:`, so such a dataset has no
source and is left out with their usual one-time WARN ("its source is no SyncSource … ignored").
Both have the REST proxy the Java adapter rides, so the port is mechanical when needed.
