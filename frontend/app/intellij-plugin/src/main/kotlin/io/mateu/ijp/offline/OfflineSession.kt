package io.mateu.ijp.offline

import java.util.Locale
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/** The sync that runs on its own while an offline-capable UI stays open: every 15 minutes (libs/mateu `PERIODIC_SYNC_MS`). */
const val PERIODIC_SYNC_MS: Long = 15 * 60_000L

/**
 * Offline operation of ONE UI for ONE owner on the desktop — the Kotlin twin of React Native's
 * `offlineSession.ts` (offline-sync.md §5, §7, §8; protocol.md §5), pure over ports so the tests drive
 * it as the plugin does ([io.mateu.ijp.api.MateuApiClient.offline] is where requests meet it).
 *
 *  - ACTIVATION: dormant until an answer's App says `offline: true`; the app target is kept in the
 *    owner's database, so the next open — offline too — resumes at once ([resume]).
 *  - SYNC (connection back, window focus, UI open, "Sync now", a timer after a failure): the manifest
 *    (datasets no longer listed are wiped and their entries `blocked` — revocation), the packs of its
 *    screens, then the engine (push the log in order, then pull). One run at a time.
 *  - LOCAL ANSWERS: for a route a pack covers, a request that cannot reach the server is answered here
 *    in the server's shape — loads, search, view / new / edit / cancel, save / create / delete, lookups;
 *    any other action there answers "Needs a connection". Online, the server is always asked first.
 *  - OWNER: every request the sync makes re-checks who is signed in; anyone else → nothing is sent.
 */
class OfflineSession(private val ports: Ports) {

    /** Where app-level actions go: the app's root route and its class. */
    data class AppTarget(val route: String, val serverSideType: String?)

    data class Request(
        val route: String,
        val consumedRoute: String,
        val actionId: String,
        val serverSideType: String?,
        val initiator: String,
        val componentState: Row,
        val parameters: Row,
        /** The action declared `offline = QUEUE`: its own path (the log) takes it, never "Needs a connection". */
        val queueable: Boolean = false,
    )

    class Ports(
        val uiId: String,
        val owner: String,
        /** the owner's database; null when there is none (yet) and [create] is false */
        val openStore: (create: Boolean) -> OfflineStore?,
        /** one app-level Mateu action with these headers → the answer increment */
        val call: (app: AppTarget, actionId: String, parameters: Row, headers: Map<String, String>) -> Row,
        val sendAction: ((action: Row, headers: Map<String, String>) -> Row)? = null,
        val currentOwner: () -> String?,
        val online: () -> Boolean,
        val locale: () -> Locale? = { null },
        val notify: (text: String, tone: String) -> Unit = { _, _ -> },
        val files: OfflineFiles.Port? = null,
        val now: () -> Long = System::currentTimeMillis,
        val newId: () -> String = UuidV7.SHARED::next,
        /** runs syncs and retry timers (a single daemon thread by default) */
        val scheduler: ScheduledExecutorService? = null,
        val unmetered: () -> Boolean = { true },
        /** moves the files a change carries (data URIs in `fileFields`) to the device: local references */
        val keepFilesLocally: ((record: Row, fileFields: List<String>, newId: () -> String) -> Row)? = null,
        /** the sync that runs on its own while the UI stays open, this long after the last one (0 = never) */
        val periodicSyncMs: Long = PERIODIC_SYNC_MS,
    )

    data class DatasetStatus(val name: String, val direction: String, val records: Int, val lastSyncedAt: Long?, val skipped: String?, val estimatedRecords: Long?)

    data class Status(
        val active: Boolean = false,
        val syncing: Boolean = false,
        val pending: Int = 0,
        val attention: Int = 0,
        val datasets: List<DatasetStatus> = emptyList(),
        val lastOutcome: String? = null,
        val lastRunAt: Long? = null,
        val storageProblem: Boolean = false,
    )

    private val scheduler: ScheduledExecutorService = ports.scheduler
        ?: Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "mateu-offline-sync").apply { isDaemon = true } }
    private var store: OfflineStore? = null
    private var app: AppTarget? = null
    @Volatile private var manifest: OfflineManifest? = null
    private val packs = java.util.concurrent.ConcurrentHashMap<String, OfflinePack>()
    @Volatile private var closed = false
    @Volatile var status: Status = Status()
        private set
    private val listeners = CopyOnWriteArrayList<(Status) -> Unit>()
    private var retry: ScheduledFuture<*>? = null
    private var periodic: ScheduledFuture<*>? = null
    private val syncLock = Any()
    private var running: java.util.concurrent.Future<SyncEngine.Result?>? = null

    val owner get() = ports.owner
    val uiId get() = ports.uiId
    val texts get() = OfflineTexts(ports.locale())
    val active get() = status.active

    fun subscribe(listener: (Status) -> Unit): () -> Unit {
        listeners += listener
        listener(status)
        return { listeners -= listener }
    }

    private fun set(change: (Status) -> Status) {
        synchronized(this) { status = change(status) }
        listeners.forEach { runCatching { it(status) } }
    }

    private val ids get() = ChangeLog.Ids(ports.newId, ports.now)

    // ── lifecycle ─────────────────────────────────────────────────────────────────────────

    /** Opens a UI that was offline-capable before (its database exists): manifest and packs at once. */
    fun resume(): Boolean {
        val s = openStore(create = false) ?: return false
        val remembered = s.getMeta(APP_META).asRow() ?: return false
        return activate(AppTarget(remembered.str("route").orEmpty(), remembered.str("serverSideType")), syncNow = false)
    }

    @Synchronized
    private fun openStore(create: Boolean): OfflineStore? {
        store?.let { return it }
        if (closed) return null
        return try {
            ports.openStore(create)?.also { store = it }
        } catch (e: Exception) {
            println("[Mateu] offline: the database could not be opened (${e.javaClass.simpleName})")
            set { it.copy(storageProblem = true) }
            null
        }
    }

    /** The app said it has offline data (`AppDto.offline`): from now on this UI works offline. */
    fun activate(target: AppTarget, syncNow: Boolean = true): Boolean {
        if (closed) return false
        app = target
        val s = openStore(create = true) ?: return false
        if (!status.active) {
            s.setMeta(APP_META, linkedMapOf("route" to target.route, "serverSideType" to target.serverSideType))
            manifest = s.getMeta(MANIFEST_META).asRow()?.let(OfflineManifest::of)
            for ((route, _) in manifest?.routes.orEmpty()) s.getMeta(packMeta(route)).asRow()?.let { packs[route] = OfflinePack(it) }
            set { it.copy(active = true) }
            refreshStatus()
        }
        if (syncNow) syncLater()
        return true
    }

    /** Sign-out / another person: the database is closed (it stays on this computer, locked). */
    fun close() {
        closed = true
        retry?.cancel(false)
        periodic?.cancel(false)
        runCatching { running?.get(30, TimeUnit.SECONDS) }
        synchronized(this) { runCatching { store?.close() }; store = null }
        if (ports.scheduler == null) scheduler.shutdownNow()
        set { it.copy(active = false) }
    }

    /** Signing out: the `wipeOnSignOut` datasets lose their records (their pending changes stay), then [close].
     *  False = they could not be deleted; it is closed all the same. */
    fun signOut(): Boolean {
        val s = store
        val toWipe = manifest?.datasets.orEmpty().filter { it.wipeOnSignOut }
        val wiped = runCatching { if (s != null && toWipe.isNotEmpty()) s.transaction {
            for (d in toWipe) {
                s.clearDataset(d.name); s.setCursor(d.name, null); s.setMeta(SyncEngine.lastSyncedAtKey(d.name), null)
            }
        } }.onFailure { println("[Mateu] offline: the data was not deleted at sign-out (${it.javaClass.simpleName})") }.isSuccess
        close()
        return wiped
    }

    /**
     * An `@Action(offline = QUEUE)` request that could not reach the server, kept in the log (the phone's
     * and the web's `enqueueAction`): sent later, once, in order, with [key] as its Idempotency-Key — the
     * key its first attempt already carried. False = not kept (nothing open, or not the database's owner).
     */
    fun enqueueAction(request: Row, key: String, label: String): Boolean {
        val s = store ?: return false
        if (!status.active) return false
        if (runCatching(ports.currentOwner).getOrNull() != ports.owner) return false
        s.transaction {
            val log = s.readLog()
            if (log.none { it.changeId == key }) {
                s.writeLog(ChangeLog.appendAction(log, LinkedHashMap(request).apply { put("label", label) }, ChangeLog.Ids({ key }, ports.now)))
            }
        }
        refreshStatus()
        return true
    }

    /**
     * The next sync on its own ([Ports.periodicSyncMs]) while the UI stays open and active: new server
     * data reaches an open screen without a focus, a reconnection or "Sync now". With no connection at
     * that moment it waits another period (reconnection has its own trigger).
     */
    private fun schedulePeriodic() {
        val every = ports.periodicSyncMs
        if (closed || !status.active || every <= 0) return
        periodic?.cancel(false)
        periodic = runCatching {
            scheduler.schedule({
                if (!closed && status.active) { if (ports.online()) syncLater() else schedulePeriodic() }
            }, every, TimeUnit.MILLISECONDS)
        }.getOrNull()
    }

    fun pendingCount(): Int = store?.readLog()?.let { ChangeLog.counts(it) }?.let { it.pending + it.attention } ?: 0

    // ── sync ──────────────────────────────────────────────────────────────────────────────

    private fun guarded(work: () -> Row): Row {
        val now = runCatching(ports.currentOwner).getOrNull()
        // only ever as the database's owner: anyone else (or nobody) and nothing is sent
        if (now != ports.owner) throw TransportException(401, "HTTP 401: not the owner")
        return work()
    }

    private val transport: WireTransport by lazy {
        WireTransport(
            { actionId, parameters, headers -> guarded { ports.call(app!!, actionId, parameters, headers) } },
            ports.sendAction?.let { send -> { action, headers -> guarded { send(action, headers) } } },
        )
    }

    /** Starts a sync on the sync thread (joins one that is running). */
    fun syncLater() {
        if (!status.active || closed) return
        synchronized(syncLock) {
            if (running?.isDone == false) return
            running = scheduler.submit<SyncEngine.Result?> { syncOnce() }
        }
    }

    /** A sync now, on the caller's thread (tests, "Sync now" off the EDT); joins one that is running. */
    fun sync(): SyncEngine.Result? {
        if (!status.active || closed) return null
        val future = synchronized(syncLock) {
            if (running?.isDone == false) running!! else scheduler.submit<SyncEngine.Result?> { syncOnce() }.also { running = it }
        }
        return future.get()
    }

    private fun syncOnce(): SyncEngine.Result? {
        val s = store ?: return null
        retry?.cancel(false)
        periodic?.cancel(false)
        set { it.copy(syncing = true) }
        var result: SyncEngine.Result? = null
        try {
            if (ports.online()) runCatching { refreshManifest(s) }.onFailure { logFailure("manifest", it) }
            result = SyncEngine(
                s, transport, manifest?.datasets.orEmpty(), Failures::classify, ports.now, ports.newId,
                unmetered = ports.unmetered, files = ports.files,
            ).run()
            report(result)
        } catch (e: Exception) {
            logFailure("sync", e)
        } finally {
            refreshStatus()
            set { it.copy(syncing = false, lastOutcome = result?.outcome ?: it.lastOutcome, lastRunAt = ports.now()) }
        }
        val after = result?.retryAfterMs
        if (after != null && !closed) retry = scheduler.schedule({ syncLater() }, after, TimeUnit.MILLISECONDS)
        else schedulePeriodic()
        return result
    }

    private fun logFailure(what: String, e: Throwable) {
        // ids and kinds only, never values
        println("[Mateu] offline: $what failed (${Failures.classify(e).kind})")
    }

    private fun report(result: SyncEngine.Result) {
        val t = texts
        if (result.pushed > 0) ports.notify(t.count("sent", result.pushed), "info")
        for (n in result.notices) if (n is SyncEngine.Notice.Discarded) ports.notify(t.text("discardedNotice", n.key), "warning")
        if (result.outcome == "signInNeeded") ports.notify(t["signInToSync"], "warning")
    }

    private fun refreshManifest(s: OfflineStore) {
        val answered = transport.manifest()
        val before = manifest
        val listed = answered.datasets.map { it.name }.toSet()
        val waiting = if (answered.signedOut) before?.datasets.orEmpty().filter { it.name !in listed } else emptyList()
        val waitingNames = waiting.map { it.name }.toSet()
        val waitingRoutes = before?.routes.orEmpty().filter { it.second in waitingNames }
        val fresh = OfflineManifest(answered.datasets + waiting, answered.routes + waitingRoutes)
        val names = fresh.datasets.map { it.name }.toSet()
        for (old in before?.datasets.orEmpty()) {
            if (old.name in names) continue
            s.transaction {
                s.clearDataset(old.name); s.setCursor(old.name, null); s.setMeta(SyncEngine.lastSyncedAtKey(old.name), null)
                s.writeLog(ChangeLog.blockDataset(s.readLog(), old.name))
                s.setMeta(unblockedKey(old.name), null)
            }
        }
        // A session that was over could also take a dataset off the list (before "signedOut" said so), and its
        // changes were blocked: once each time it is back on the list they wait again. Only once: what the
        // server refuses after that (403) stays blocked until the user tries again.
        if (!answered.signedOut) for (name in listed) {
            if (s.getMeta(unblockedKey(name)) == true) continue
            s.transaction { s.writeLog(ChangeLog.unblockDataset(s.readLog(), name)); s.setMeta(unblockedKey(name), true) }
        }
        manifest = fresh
        s.setMeta(MANIFEST_META, linkedMapOf(
            "datasets" to fresh.datasets.map(::datasetMap),
            "routes" to fresh.routes.map { linkedMapOf("route" to it.first, "dataset" to it.second) },
        ))
        // the version field comes with the manifest (the pull says it again)
        for (d in fresh.datasets) if (d.versionField != null) s.setMeta(SyncEngine.versionFieldKey(d.name), d.versionField)
        for ((route, _) in answered.routes) {
            try {
                val pack = transport.pack(route)
                packs[route] = pack
                s.setMeta(packMeta(route), pack.raw)
                if (pack.indexFields.isNotEmpty()) s.setIndexFields(pack.dataset, pack.indexFields)
            } catch (e: Exception) {
                logFailure("pack $route", e)
            }
        }
        for ((route, _) in before?.routes.orEmpty()) if (fresh.routes.none { it.first == route }) { packs.remove(route); s.setMeta(packMeta(route), null) }
    }

    private fun datasetMap(d: OfflineDataset): Row = linkedMapOf(
        "name" to d.name, "direction" to d.direction, "key" to d.key, "conflicts" to d.conflicts, "keepForSeconds" to d.keepForSeconds,
        "keepAfterPush" to d.keepAfterPush, "wipeOnSignOut" to d.wipeOnSignOut, "canCreateOffline" to d.canCreateOffline,
        "fileFields" to d.fileFields, "preload" to d.preload, "estimatedRecords" to d.estimatedRecords, "versionField" to d.versionField,
        "rest" to d.rest?.let { linkedMapOf("list" to it.list, "record" to it.record, "create" to it.create, "update" to it.update, "delete" to it.delete, "searchable" to it.searchable) },
    )

    fun refreshStatus() {
        val s = store ?: return
        val counts = ChangeLog.counts(s.readLog())
        val wifi = runCatching(ports.unmetered).getOrDefault(false)
        val datasets = manifest?.datasets.orEmpty().map { d ->
            DatasetStatus(
                d.name, d.direction, s.getRecords(d.name).size,
                (s.getMeta(SyncEngine.lastSyncedAtKey(d.name)) as? Number)?.toLong(),
                SyncEngine.preloadSkip(s, d, wifi), d.estimatedRecords,
            )
        }
        set { it.copy(pending = counts.pending, attention = counts.attention, datasets = datasets) }
    }

    /** An `onDemand` dataset is downloaded now. */
    fun download(dataset: String) {
        store?.let { SyncEngine.requestDataset(it, dataset) }
        syncLater()
    }

    // ── the log, for the Sync tool window ─────────────────────────────────────────────────

    fun entries(): List<LogEntry> = store?.readLog()?.filter { it.status != "done" }.orEmpty()

    /** A blocked change of a dataset the user can't hold has nothing that would send it: it stays blocked. */
    fun canRetry(e: LogEntry) = e.status == "rejected" || (e.status == "blocked" && (e.kind == "action" || datasetOf(e.dataset) != null))

    fun retry(changeId: String) {
        if (entries().any { it.changeId == changeId && it.status == "blocked" && !canRetry(it) }) return
        editLog { ChangeLog.retryEntry(it, changeId) }
        syncLater()
    }

    /** Discards a change; a record with nothing else pending gets its server value back. */
    fun discard(changeId: String) {
        val s = store ?: return
        s.transaction {
            val log = s.readLog()
            val entry = log.find { it.changeId == changeId } ?: return@transaction
            var next = ChangeLog.discardEntry(log, changeId)
            if (entry.kind == "change") {
                val rest = next.filter { it.dataset == entry.dataset && it.key == entry.key && it.status != "done" }
                val record = s.getRecord(entry.dataset, entry.key)
                if (rest.isEmpty() && record != null) {
                    if (record.base == null) s.deleteRecord(entry.dataset, entry.key)
                    else s.putRecord(record.copy(record = record.serverRecord ?: record.base, deleted = false, localStatus = "clean", serverChanged = false, serverRecord = null))
                }
                if (rest.isNotEmpty() && entry.op == "create") {
                    next = ChangeLog.discardRecord(next, entry.dataset, entry.key)
                    s.deleteRecord(entry.dataset, entry.key)
                }
            }
            s.writeLog(next)
        }
        refreshStatus()
    }

    /** The RecordMerge metadata of a conflicted change (labels from the pack's form). */
    fun conflictView(changeId: String): Row? {
        val s = store ?: return null
        val entry = s.readLog().find { it.changeId == changeId } ?: return null
        val def = datasetOf(entry.dataset)
        return Conflicts.recordMerge(entry, s.getRecord(entry.dataset, entry.key), texts, labelsOf(entry.dataset),
            listOfNotNull(def?.key ?: "id", def?.versionField ?: "version"))
    }

    /** The RecordMerge's button: the decision becomes a new change on the server's current version. */
    fun resolve(parameters: Row): LogEntry? {
        val s = store ?: return null
        val out = Conflicts.resolveFromMerge(s, parameters, ids)
        refreshStatus()
        syncLater()
        return out
    }

    private fun editLog(edit: (List<LogEntry>) -> List<LogEntry>) {
        val s = store ?: return
        s.transaction { s.writeLog(edit(s.readLog())) }
        refreshStatus()
    }

    /** A change about to be recorded: the files its file fields carry go to this computer's folder. */
    private fun withLocalFiles(def: OfflineDataset, change: LocalChanges.Change): LocalChanges.Change {
        val keep = ports.keepFilesLocally
        if (keep == null || def.fileFields.isEmpty()) return change
        val record = change.record?.let { keep(it, def.fileFields, ports.newId) }
        val changed = change.changedFields?.let { cf ->
            LinkedHashMap(cf).apply { for (f in def.fileFields) if (containsKey(f) && record != null && record.containsKey(f)) put(f, record[f]) }
        }
        return change.copy(record = record, changedFields = changed)
    }

    /** A YAML page's REST source call (protocol.md §7): through [RestSources.intercept] with this copy. */
    fun interceptRest(call: RestSources.Call, online: () -> Any?): Any? {
        val s = store ?: return online()
        return RestSources.intercept(LocalChanges.Ports(s, ports.newId, ports.now), manifest?.datasets.orEmpty(), { !ports.online() }, call, online) { refreshStatus() }
    }

    // ── local answers ─────────────────────────────────────────────────────────────────────

    fun datasetOf(name: String): OfflineDataset? = manifest?.datasets?.find { it.name == name }

    private fun labelsOf(dataset: String): Map<String, String> {
        val labels = HashMap<String, String>()
        fun walk(n: Any?) {
            when (n) {
                is List<*> -> n.forEach(::walk)
                is Map<*, *> -> {
                    if (n["type"] == "FormField" && n["fieldId"] is String && n["label"] is String) labels[n["fieldId"] as String] = n["label"] as String
                    n.values.forEach(::walk)
                }
            }
        }
        val pack = packs.values.find { it.dataset == dataset }
        walk(pack?.edit ?: pack?.view)
        return labels
    }

    fun packOf(route: String): OfflinePack? {
        if (!status.active) return null
        return packs.values.find { LocalAnswers.routeOf(it, route) != null }
    }

    private fun isShellLoad(rq: Request) = rq.actionId == "" && rq.consumedRoute == "_empty"

    /** Whether this session may answer [rq] when the server cannot. */
    fun covers(rq: Request): Boolean = status.active && (rq.actionId == Conflicts.RESOLVE_ACTION || packOf(rq.route) != null || isShellLoad(rq))

    /** An online answer passed by: activation, the shell kept for offline, onDemand asked for, rows marked. */
    fun observe(rq: Request, increment: Row): Row {
        if (!status.active) offlineAppOf(increment)?.let { activate(it) }
        val s = store
        if (!status.active || s == null) return increment
        if (isShellLoad(rq)) { runCatching { s.setMeta(shellMeta(rq.route.trim('/')), increment) }; return increment }
        val pack = packOf(rq.route) ?: return increment
        val def = datasetOf(pack.dataset)
        if (rq.actionId == "" && def != null && def.preload.lowercase().replace("-", "").replace("_", "") == "ondemand" &&
            s.getMeta(SyncEngine.requestedKey(def.name)) != true
        ) download(def.name)
        if (rq.actionId == "search") return markRows(increment, pack)
        return increment
    }

    @Suppress("UNCHECKED_CAST")
    private fun markRows(increment: Row, pack: OfflinePack): Row {
        val s = store ?: return increment
        val keyField = datasetOf(pack.dataset)?.key ?: "id"
        val local = s.getRecords(pack.dataset, includeDeleted = true).filter { it.localStatus != "clean" }.associateBy { it.key }
        if (local.isEmpty()) return increment
        for (f in increment["fragments"].asRows()) for (v in f["data"].asRow().orEmpty().values) {
            val content = (v as? Map<*, *>)?.get("page")?.let { it as? Map<*, *> }?.get("content") as? List<*> ?: continue
            for (row in content) {
                val r = (row as? MutableMap<String, Any?>) ?: continue
                local[r[keyField]?.toString()]?.let { r["_mateuNotSynced"] = it.localStatus }
            }
        }
        return increment
    }

    /** The "Offline — data from 2 h ago" / "Connect once…" line while offline (null: nothing to say). */
    fun offlineLine(): String? {
        val pulled = status.datasets.filter { it.direction.lowercase() != "up" && it.skipped == null }
        if (pulled.isEmpty()) return null
        val synced = pulled.mapNotNull { it.lastSyncedAt }
        if (synced.isEmpty()) return texts["firstUse"]
        return texts.text("stale", texts.ago(synced.min(), ports.now()))
    }

    /** The local answer of [rq] (null: not one to answer here — the original failure stands). */
    fun answer(rq: Request): Row? {
        val s = store
        if (!status.active || s == null) return null
        val t = texts
        if (rq.actionId == Conflicts.RESOLVE_ACTION) {
            resolve(rq.parameters)
            return messageAnswer(null, t["savedOffline"], "info").apply { put("commands", listOf(command("CloseModal", null))) }
        }
        if (isShellLoad(rq)) return s.getMeta(shellMeta(rq.route.trim('/'))).asRow()?.let { LocalAnswers.deepCopy(it) }
        val pack = packOf(rq.route) ?: return null
        val def = datasetOf(pack.dataset) ?: return null
        val at = LocalAnswers.routeOf(pack, rq.route)!!
        val id = rq.actionId
        val initiator = rq.initiator
        if (!LocalAnswers.answersOffline(pack, id)) return if (rq.queueable) null else messageAnswer(t["needsConnection"], t["needsConnectionText"], "warning")
        if (id == "" || id == "__load__") {
            if (at.kind == "list") return retarget(LocalAnswers.answerLoad(pack, rq.route, null), initiator)
            val record = at.key?.let { s.getRecord(pack.dataset, it) }
            val answer = LocalAnswers.answerLoad(pack, rq.route, record) ?: return messageAnswer(null, t["notOnDevice"], "warning")
            if (at.kind == "create" || record == null) return retarget(answer, initiator)
            val labelled = LocalAnswers.lookupKeysOf(pack, record.record).map { (field, lookup, keys) ->
                field to keys.map { key -> key to LocalAnswers.lookupLabelOf(lookup, key, s.getRecord(lookup.dataset, key)?.record) }
            }
            return retarget(relabel(LocalAnswers.withLookupData(answer, labelled), LocalAnswers.recordTitleOf(pack, record.record, record.key)), initiator)
        }
        if (id == "search") return markRows(LocalAnswers.answerSearch(pack, s.getRecords(pack.dataset), rq.componentState, initiator), pack)
        LocalAnswers.lookupFieldOfAction(id)?.let { field ->
            val lookup = LocalAnswers.lookupOf(pack, field) ?: return messageAnswer(t["needsConnection"], t["needsConnectionText"], "warning")
            return LocalAnswers.answerLookupSearch(field, lookup, datasetOf(lookup.dataset)?.key ?: "id", s.getRecords(lookup.dataset), rq.parameters, initiator)
        }
        val base = pack.route.trim('/')
        val crudRoute = "/$base"
        val keyField = def.key
        val changePorts = LocalChanges.Ports(s, ports.newId, ports.now)
        return when (id) {
            "view" -> {
                val key = (rq.parameters[keyField] ?: rq.parameters["id"] ?: at.key)?.toString().orEmpty()
                if (key.isEmpty()) null else flip(initiator, crudRoute, "/$key", "/$base/$key")
            }
            "new" -> if (pack.create != null) flip(initiator, crudRoute, "/new", "/$base/new") else messageAnswer(t["needsConnection"], t["needsConnectionText"], "warning")
            "edit" -> if (at.key != null && pack.edit != null) flip(initiator, crudRoute, "/${at.key}/edit", "/${at.key}/edit") else null
            "cancel-edit" -> at.key?.let { flip(initiator, crudRoute, "/$it", "/$it", clean = true) }
            "cancel-new" -> flip(initiator, crudRoute, "/list", "", clean = true)
            "save" -> {
                val key = at.key ?: return null
                val stored = s.getRecord(pack.dataset, key) ?: return messageAnswer(null, t["notOnDevice"], "warning")
                when (val w = LocalAnswers.changeForSave(pack, stored, rq.componentState, t["fieldRequired"])) {
                    is LocalAnswers.Write.Invalid -> validationAnswer(t["validation"], w.fieldErrors)
                    is LocalAnswers.Write.Ok -> {
                        LocalChanges.record(changePorts, def, withLocalFiles(def, w.change))
                        refreshStatus()
                        flip(initiator, crudRoute, "/$key", "/$key", clean = true, saved = t["savedOffline"])
                    }
                }
            }
            "create" -> when (val w = LocalAnswers.changeForCreate(pack, rq.componentState, t["fieldRequired"])) {
                is LocalAnswers.Write.Invalid -> validationAnswer(t["validation"], w.fieldErrors)
                is LocalAnswers.Write.Ok -> {
                    val key = LocalChanges.record(changePorts, def, withLocalFiles(def, w.change)).key
                    refreshStatus()
                    flip(initiator, crudRoute, "/$key", "/$base/$key", clean = true, saved = t["savedOffline"])
                }
            }
            "delete" -> {
                val selected = rq.componentState["crud_selected_items"]
                val keys = if (selected is List<*>) selected.mapNotNull { r -> (if (r is Map<*, *>) r[keyField] else r)?.toString() }
                else listOfNotNull(at.key)
                var done = 0
                for (key in keys) {
                    try { LocalChanges.record(changePorts, def, LocalChanges.Change("delete", key)); done++ } catch (e: LocalChanges.UnknownRecordException) { /* not here */ }
                }
                refreshStatus()
                val state = LinkedHashMap(rq.componentState).apply { put("crud_selected_items", emptyList<Any>()) }
                val answer = markRows(LocalAnswers.answerSearch(pack, s.getRecords(pack.dataset), state, initiator), pack).toMutableMap()
                answer["messages"] = listOf(message(null, t.count("deletedOffline", done), "info"))
                answer
            }
            else -> if (rq.queueable) null else messageAnswer(t["needsConnection"], t["needsConnectionText"], "warning")
        }
    }

    companion object {
        private const val APP_META = "offline.app"
        private const val MANIFEST_META = "offline.manifest"
        private fun packMeta(route: String) = "offline.pack.$route"
        private fun unblockedKey(dataset: String) = "offline.unblocked.$dataset"
        private fun shellMeta(route: String) = "offline.shell.$route"

        /** The app of an answer whose App shell declares offline data (`AppDto.offline: true`), else null. */
        fun offlineAppOf(increment: Row?): AppTarget? {
            for (f in increment?.get("fragments").asRows()) {
                val meta = f["component"].asRow()?.get("metadata").asRow() ?: continue
                if (meta["type"] == "App" && meta["offline"] == true) return AppTarget(meta.str("rootRoute").orEmpty(), meta.str("serverSideType"))
            }
            return null
        }

        private fun empty(): MutableMap<String, Any?> = linkedMapOf("commands" to emptyList<Any>(), "messages" to emptyList<Any>(), "fragments" to emptyList<Any>())

        private fun message(title: String?, text: String, variant: String): Row =
            linkedMapOf("variant" to variant, "title" to title, "text" to text, "duration" to if (variant == "error") 0 else 4000)

        private fun command(type: String, data: Any?): Row = linkedMapOf("targetComponentId" to null, "type" to type, "data" to data)

        fun messageAnswer(title: String?, text: String, variant: String): MutableMap<String, Any?> = empty().apply { put("messages", listOf(message(title, text, variant))) }

        private fun validationAnswer(title: String, errors: Map<String, String>) = messageAnswer(title, errors.values.joinToString(" · "), "error")

        /** The crud's own answer to view / new / edit / cancel / save / create: its `_route` moves and history follows. */
        private fun flip(initiator: String, componentRoute: String, route: String, push: String, clean: Boolean = false, saved: String? = null): Row {
            val out = empty()
            out["commands"] = listOf(command("PushStateToHistory", push)) + if (clean) listOf(command("MarkAsClean", null)) else emptyList()
            out["fragments"] = listOf(linkedMapOf(
                "targetComponentId" to initiator, "component" to null, "data" to null, "action" to "Replace", "containerId" to null,
                "state" to linkedMapOf("_route" to route, "_componentRoute" to componentRoute, "_componentRouteEstablished" to false),
            ))
            if (saved != null) out["messages"] = listOf(message(null, saved, "info"))
            return out
        }

        /** A template drawn from an EMPTY record is titled as one: the window title (and its copies) become the record's name. */
        private fun relabel(answer: MutableMap<String, Any?>?, label: String?): MutableMap<String, Any?>? {
            if (answer == null || label == null) return answer
            val placeholder = answer["commands"].asRows().find { it["type"] == "SetWindowTitle" }?.get("data") as? String ?: return answer
            fun swap(v: Any?): Any? = when {
                v == placeholder -> label
                v is List<*> -> v.map(::swap)
                v is Map<*, *> -> LinkedHashMap<String, Any?>().apply { v.forEach { (k, x) -> put(k.toString(), if (k == "state") x else swap(x)) } }
                else -> v
            }
            @Suppress("UNCHECKED_CAST")
            return swap(answer) as MutableMap<String, Any?>
        }

        /** A template answer aimed at the component that asked (the pack's were made with no initiator). */
        @Suppress("UNCHECKED_CAST")
        private fun retarget(answer: MutableMap<String, Any?>?, initiator: String): Row? {
            if (answer == null) return null
            for (f in (answer["fragments"] as? List<*>).orEmpty().filterIsInstance<MutableMap<String, Any?>>()) {
                if (f["targetComponentId"] == null) f["targetComponentId"] = initiator
                val component = f["component"] as? MutableMap<String, Any?>
                val cid = component?.get("id") as? String
                if (cid != null && cid.startsWith("null_")) component["id"] = initiator + "_" + cid.removePrefix("null_")
            }
            return answer
        }
    }
}
