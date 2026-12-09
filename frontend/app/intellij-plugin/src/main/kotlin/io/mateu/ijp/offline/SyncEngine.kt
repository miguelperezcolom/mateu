package io.mateu.ijp.offline

/** A request that failed as a request, with its HTTP status when there was one. */
class TransportException(val status: Int?, message: String, val fileRefusal: String? = null, cause: Throwable? = null) : RuntimeException(message, cause)

/**
 * What a failed request means (the kinds of the web's `requestPolicy`): offline | timeout | server |
 * unauthorized | forbidden | notFound | client | unknown.
 */
object Failures {
    data class Classified(val kind: String, val message: String?)

    private val HTTP_STATUS = Regex("HTTP (\\d{3})")

    fun statusOf(e: Throwable?): Int? {
        var t = e
        while (t != null) {
            if (t is TransportException) return t.status
            if (t is io.mateu.ijp.api.UnauthorizedException) return 401
            if (t is io.mateu.ijp.api.StaleScreenException) return 403
            HTTP_STATUS.find(t.message.orEmpty())?.let { return it.groupValues[1].toInt() }
            t = t.cause
        }
        return null
    }

    private fun isConnection(e: Throwable?): Boolean {
        var t = e
        while (t != null) {
            if (t is java.net.ConnectException || t is java.net.UnknownHostException || t is java.net.NoRouteToHostException ||
                t is java.nio.channels.UnresolvedAddressException || (t is java.io.IOException && t !is java.net.http.HttpTimeoutException && t.message?.contains("closed", true) == true)
            ) return true
            t = t.cause
        }
        return false
    }

    private fun isTimeout(e: Throwable?): Boolean {
        var t = e
        while (t != null) {
            if (t is java.net.http.HttpTimeoutException || t is java.net.SocketTimeoutException) return true
            t = t.cause
        }
        return false
    }

    fun classify(e: Throwable): Classified {
        val status = statusOf(e)
        val kind = when {
            status == null && isTimeout(e) -> "timeout"
            status == null && (isConnection(e) || e is java.io.IOException) -> "offline"
            status == 401 -> "unauthorized"
            status == 403 -> "forbidden"
            status == 404 -> "notFound"
            status == 408 || status == 504 -> "timeout"
            status != null && status >= 500 -> "server"
            status != null && status >= 400 -> "client"
            else -> "unknown"
        }
        return Classified(kind, e.message)
    }
}

/** Speaks protocol.md §2; throws (a [TransportException] or an I/O error) when a request fails as a request. */
interface SyncTransport {
    fun pull(dataset: String, cursor: String?, limit: Int): PullPage
    fun push(dataset: String, change: WireChange, idempotencyKey: String): PushResult
    /** a queued request sent again as it was; null message = done */
    fun action(action: Row, idempotencyKey: String): ActionOutcome = ActionOutcome(false, null)
    fun uploadTicket(dataset: String, field: String, count: Int): UploadTicket? = null
}

data class ActionOutcome(val done: Boolean, val message: String?)

/**
 * The sync cycle (offline-sync.md §5.3, protocol.md §4) — port of `syncEngine.ts`: PUSH the log in
 * order (changeId as Idempotency-Key; accepted → adopt; rejected → stop; conflict → the dataset's
 * policy, ASK stops), then PULL every Down/Both dataset page by page (each page in one transaction,
 * pending records kept and flagged `serverChanged`). A transport failure the classifier calls offline /
 * timeout / server WAITS (`retryAfterMs` 30 s doubling to 10 min; offline: wait for the connection);
 * 401 → signInNeeded; 403 → the dataset is wiped and its entries `blocked`.
 */
class SyncEngine(
    private val store: OfflineStore,
    private val transport: SyncTransport,
    private val datasets: List<OfflineDataset>,
    private val classify: (Throwable) -> Failures.Classified = Failures::classify,
    private val now: () -> Long = System::currentTimeMillis,
    private val newId: () -> String = UuidV7.SHARED::next,
    private val pageSize: Int = 500,
    private val unmetered: () -> Boolean = { true },
    private val files: OfflineFiles.Port? = null,
    private val onProgress: (String, Int) -> Unit = { _, _ -> },
) {
    sealed class Notice {
        data class Discarded(val dataset: String, val key: String) : Notice()
        data class Merged(val dataset: String, val key: String) : Notice()
        data class Forced(val dataset: String, val key: String) : Notice()
        data class Blocked(val dataset: String) : Notice()
        data class PullFailed(val dataset: String, val message: String?) : Notice()
    }

    data class Result(
        /** synced | stopped | waiting | signInNeeded */
        val outcome: String,
        val pushed: Int,
        val pulled: Map<String, Int>,
        val stoppedAt: LogEntry?,
        val waitingFor: String?,
        val notices: List<Notice>,
        val skipped: Map<String, String>,
        val retryAfterMs: Long?,
    )

    companion object {
        const val RETRY_ATTEMPT_META = "offline.retryAttempt"
        fun lastSyncedAtKey(dataset: String) = "offline.lastSyncedAt.$dataset"
        fun versionFieldKey(dataset: String) = "offline.versionField.$dataset"
        fun requestedKey(dataset: String) = "offline.requested.$dataset"

        /** 30 s doubling to 10 min. */
        fun retryDelay(attempt: Int): Long = minOf(30_000L shl attempt.coerceIn(0, 10), 600_000L)

        /** `serverWins` / `SERVER_WINS` / `server-wins` → `server_wins`; anything else → `ask`. */
        fun policyOf(d: OfflineDataset?): String {
            val p = (d?.conflicts ?: "ask").replace(Regex("([a-z])([A-Z])"), "$1_$2").lowercase().replace('-', '_')
            return if (p in setOf("server_wins", "client_wins", "merge_fields")) p else "ask"
        }

        private fun preloadOf(d: OfflineDataset) = d.preload.lowercase().replace("-", "").replace("_", "")

        /** Why a dataset is not pulled now (wifiOnly / onDemand), or null when it is. */
        fun preloadSkip(store: OfflineStore, d: OfflineDataset, unmetered: Boolean): String? = when (preloadOf(d)) {
            "wifionly" -> if (unmetered) null else "wifiOnly"
            "ondemand" -> if (store.getMeta(requestedKey(d.name)) == true) null else "onDemand"
            else -> null
        }

        fun requestDataset(store: OfflineStore, dataset: String) = store.setMeta(requestedKey(dataset), true)

        private val WAITING = setOf("offline", "timeout", "server")
        private const val MAX_STEPS = 100_000
    }

    private class Stop(val outcome: String, val waitingFor: String? = null) : RuntimeException(outcome)

    private val defs = datasets.associateBy { it.name }
    private val ids = ChangeLog.Ids(newId, now)
    private var pushed = 0
    private val pulled = LinkedHashMap<String, Int>()
    private val notices = ArrayList<Notice>()
    private val skipped = LinkedHashMap<String, String>()
    private var stoppedAt: LogEntry? = null
    private val tickets = HashMap<String, UploadTicket>()

    private fun keyOf(record: Row?, field: String): String? = record?.get(field)?.toString()

    private fun versionField(dataset: String): String? = store.getMeta(versionFieldKey(dataset))?.toString()

    private fun wipe(dataset: String) {
        store.transaction {
            store.clearDataset(dataset)
            store.setCursor(dataset, null)
            store.writeLog(ChangeLog.blockDataset(store.readLog(), dataset))
        }
        notices += Notice.Blocked(dataset)
    }

    private fun failure(e: Throwable): Failures.Classified {
        val f = classify(e)
        if (f.kind in WAITING) throw Stop("waiting", f.kind)
        if (f.kind == "unauthorized") throw Stop("signInNeeded")
        return f
    }

    private fun setRecord(entry: LogEntry, patch: (StoredRecord) -> StoredRecord) {
        store.getRecord(entry.dataset, entry.key)?.let { store.putRecord(patch(it)) }
    }

    private fun entryNow(changeId: String) = store.readLog().find { it.changeId == changeId }

    private fun onAccepted(entry: LogEntry, res: PushResult.Accepted) {
        val def = defs[entry.dataset]
        val stored = res.stored
        val newKey = keyOf(stored, def?.key ?: "id") ?: entry.key
        store.transaction {
            val log = ChangeLog.applyAccepted(store.readLog(), entry.changeId, res.newVersion, newKey)
            store.writeLog(log)
            val local = store.getRecord(entry.dataset, entry.key)
            if (newKey != entry.key) store.deleteRecord(entry.dataset, entry.key)
            if (entry.op == "delete") { store.deleteRecord(entry.dataset, newKey); return@transaction }
            val stillPending = ChangeLog.hasPendingFor(log, entry.dataset, newKey)
            if (!stillPending && (def?.direction ?: "both").lowercase() == "up" && def?.keepAfterPush != true) {
                store.deleteRecord(entry.dataset, newKey); return@transaction
            }
            val base = stored ?: local?.record ?: entry.record ?: emptyMap()
            store.putRecord(StoredRecord(entry.dataset, newKey, if (stillPending && local != null) local.record else base, base, res.newVersion, if (stillPending) "pending" else "clean"))
        }
    }

    private fun release(entry: LogEntry) {
        val port = files ?: return
        if (entry.uploaded == null || defs[entry.dataset]?.keepAfterPush == true) return
        for (ref in entry.uploaded.keys) runCatching { port.release(ref) }
    }

    private fun fileFailure(e: Throwable): String {
        when (Failures.statusOf(e)) { 413 -> return OfflineFiles.FILE_TOO_LARGE; 415 -> return OfflineFiles.FILE_NOT_ACCEPTED }
        val f = failure(e)
        return (e as? TransportException)?.fileRefusal ?: f.message ?: OfflineFiles.FILE_NOT_UPLOADED
    }

    /** Uploads the entry's local files, writing each stored value back before the next; null = ok. */
    private fun uploadFiles(entry: LogEntry): Pair<LogEntry?, Map<String, String>?> {
        val fileFields = defs[entry.dataset]?.fileFields.orEmpty()
        val refs = OfflineFiles.localRefsOf(entry, fileFields)
        if (refs.isEmpty()) return entry to null
        var current = entry
        val pendingUploads = refs.filter { current.uploaded?.containsKey(it.ref) != true }
        if (pendingUploads.isNotEmpty() && files == null) {
            return null to pendingUploads.associate { it.field to OfflineFiles.FILES_NOT_SUPPORTED }
        }
        for ((field, ref) in refs) {
            var value = current.uploaded?.get(ref)
            if (value == null) {
                val cacheKey = "${entry.dataset}\u0000$field"
                try {
                    val ticket = tickets[cacheKey] ?: run {
                        val count = maxOf(1, OfflineFiles.pendingFileCount(store.readLog(), entry.dataset, field))
                        (transport.uploadTicket(entry.dataset, field, count) ?: return null to mapOf(field to OfflineFiles.FILES_NOT_SUPPORTED))
                            .also { tickets[cacheKey] = it }
                    }
                    value = files!!.upload(ref, ticket)
                } catch (e: Stop) {
                    throw e
                } catch (e: Exception) {
                    return null to mapOf(field to fileFailure(e))
                }
            }
            val next = OfflineFiles.entryWithUploads(current, fileFields, mapOf(ref to value))
            store.transaction {
                store.writeLog(store.readLog().map { if (it.changeId == entry.changeId) next else it })
                store.getRecord(entry.dataset, entry.key)?.let { local ->
                    store.putRecord(local.copy(record = OfflineFiles.withStoredFiles(local.record, fileFields, next.uploaded.orEmpty()) ?: local.record))
                }
            }
            current = next
        }
        return current to null
    }

    private fun onConflict(entry: LogEntry, res: PushResult.Conflict): Boolean {
        val def = defs[entry.dataset]
        val policy = policyOf(def)
        val current = res.current
        val log = store.readLog()
        if (policy == "server_wins") {
            store.transaction {
                store.writeLog(ChangeLog.discardRecord(log, entry.dataset, entry.key))
                if (current != null) store.putRecord(StoredRecord(entry.dataset, entry.key, current, current, res.currentVersion, "clean"))
                else store.deleteRecord(entry.dataset, entry.key)
            }
            notices += Notice.Discarded(entry.dataset, entry.key)
            return true
        }
        if (policy == "client_wins" && !entry.forced) {
            store.writeLog(ChangeLog.replaceEntry(log, entry.changeId, ids) { it.copy(baseVersion = res.currentVersion, forced = true) })
            notices += Notice.Forced(entry.dataset, entry.key)
            return true
        }
        if (policy == "merge_fields" && !entry.forced && entry.op != "delete" && current != null) {
            val local = store.getRecord(entry.dataset, entry.key)
            val ignore = listOfNotNull(versionField(entry.dataset))
            val mine = entry.record ?: LinkedHashMap(local?.base.orEmpty()).apply { putAll(entry.changedFields.orEmpty()) }
            val outcome = Merge.merge3(local?.base, mine, current, ignore)
            if (outcome.conflicts.isEmpty()) {
                store.transaction {
                    store.writeLog(ChangeLog.replaceEntry(log, entry.changeId, ids) {
                        it.copy(
                            record = outcome.merged,
                            changedFields = if (entry.op == "update") Merge.changedFieldsBetween(current, outcome.merged, ignore) else null,
                            baseVersion = res.currentVersion, forced = true,
                        )
                    })
                    setRecord(entry) { it.copy(record = outcome.merged, base = current, version = res.currentVersion) }
                }
                notices += Notice.Merged(entry.dataset, entry.key)
                return true
            }
        }
        store.transaction {
            store.writeLog(ChangeLog.markConflict(log, entry.changeId, linkedMapOf("current" to current, "currentVersion" to res.currentVersion)))
            setRecord(entry) { it.copy(localStatus = "conflict", serverRecord = current) }
        }
        stoppedAt = entryNow(entry.changeId)
        return false
    }

    private fun reject(entry: LogEntry, message: String?, fieldErrors: Map<String, String>?) {
        store.transaction {
            store.writeLog(ChangeLog.markRejected(store.readLog(), entry.changeId, linkedMapOf<String, Any?>("message" to message).apply { if (fieldErrors != null) put("fieldErrors", fieldErrors) }))
            setRecord(entry) { it.copy(localStatus = "rejected") }
        }
        stoppedAt = entryNow(entry.changeId)
    }

    private fun push() {
        repeat(MAX_STEPS) {
            val log = store.readLog()
            var entry = when (val next = ChangeLog.nextToSend(log)) {
                is ChangeLog.Next.Empty -> return
                is ChangeLog.Next.Blocked -> { stoppedAt = next.entry; return }
                is ChangeLog.Next.Send -> next.entry
            }
            if (entry.kind == "change") {
                val (prepared, errors) = uploadFiles(entry)
                if (errors != null) { reject(entry, errors.values.first(), errors); return }
                entry = prepared!!
            }
            onProgress("push", pushed)
            store.writeLog(ChangeLog.markSending(store.readLog(), entry.changeId))
            if (entry.kind == "action") {
                val outcome = try {
                    transport.action(entry.action.orEmpty(), entry.changeId)
                } catch (e: Exception) {
                    store.writeLog(ChangeLog.backToPending(store.readLog(), entry.changeId))
                    ActionOutcome(false, failure(e).message)
                }
                if (outcome.done) {
                    store.writeLog(ChangeLog.applyAccepted(store.readLog(), entry.changeId))
                    pushed++
                    return@repeat
                }
                store.writeLog(ChangeLog.markRejected(store.readLog(), entry.changeId, linkedMapOf("message" to outcome.message)))
                stoppedAt = entryNow(entry.changeId)
                return
            }
            val res = try {
                transport.push(entry.dataset, entry.toWire(), entry.changeId)
            } catch (e: Exception) {
                store.writeLog(ChangeLog.backToPending(store.readLog(), entry.changeId))
                val f = failure(e)
                if (f.kind == "forbidden") { wipe(entry.dataset); return@repeat }
                PushResult.Rejected(f.message, null)
            }
            when (res) {
                is PushResult.Accepted -> { onAccepted(entry, res); release(entry); pushed++ }
                is PushResult.Conflict -> if (!onConflict(entry, res)) return
                is PushResult.Rejected -> { reject(entry, res.message, res.fieldErrors); return }
            }
        }
    }

    private fun applyPage(def: OfflineDataset, page: PullPage, resetting: Boolean) {
        store.transaction {
            val log = store.readLog()
            if (page.versionFieldGiven) store.setMeta(versionFieldKey(def.name), page.versionField)
            val vf = page.versionField ?: versionField(def.name)
            if (resetting) {
                for (r in store.getRecords(def.name, includeDeleted = true)) if (!ChangeLog.hasPendingFor(log, def.name, r.key)) store.deleteRecord(def.name, r.key)
            }
            for (upsert in page.upserts) {
                val key = keyOf(upsert, def.key) ?: continue
                val version = vf?.let { upsert[it] }
                val existing = store.getRecord(def.name, key)
                if (existing != null && ChangeLog.hasPendingFor(log, def.name, key)) {
                    val moved = if (vf != null) !Merge.sameValue(version, existing.version) else !Merge.sameValue(upsert, existing.base)
                    if (moved) store.putRecord(existing.copy(serverChanged = true, serverRecord = upsert))
                    continue
                }
                store.putRecord(StoredRecord(def.name, key, upsert, upsert, version, "clean"))
            }
            for (key in page.deletedKeys) {
                val existing = store.getRecord(def.name, key)
                if (existing != null && ChangeLog.hasPendingFor(log, def.name, key)) store.putRecord(existing.copy(serverChanged = true, serverRecord = null))
                else store.deleteRecord(def.name, key)
            }
            store.setCursor(def.name, page.nextCursor)
        }
    }

    private fun pull() {
        val wifi = runCatching(unmetered).getOrDefault(false)
        for (def in datasets.filter { it.pulls }) {
            preloadSkip(store, def, wifi)?.let { skipped[def.name] = it; continue }
            var count = 0
            try {
                var cursor = store.getCursor(def.name)
                var resetDone = false
                for (step in 0 until MAX_STEPS) {
                    val page = transport.pull(def.name, cursor, pageSize)
                    val resetting = page.resetRequired && !resetDone
                    applyPage(def, page, resetting)
                    resetDone = resetDone || resetting
                    count += page.upserts.size
                    onProgress("pull", count)
                    val next = page.nextCursor
                    if (!page.more || next == cursor) break
                    cursor = next
                }
                store.setMeta(lastSyncedAtKey(def.name), now())
            } catch (e: Stop) {
                throw e
            } catch (e: Exception) {
                val f = failure(e)
                if (f.kind == "forbidden") wipe(def.name) else notices += Notice.PullFailed(def.name, f.message)
            } finally {
                pulled[def.name] = count
            }
        }
    }

    /** One run (call it on a background thread; the session keeps runs one at a time). */
    fun run(): Result {
        var outcome = "synced"
        var waitingFor: String? = null
        var retryAfter: Long? = null
        try {
            push()
            pull()
            if (stoppedAt != null) outcome = "stopped"
            store.setMeta(RETRY_ATTEMPT_META, 0)
        } catch (e: Stop) {
            outcome = e.outcome
            waitingFor = e.waitingFor
            if (e.outcome == "waiting" && e.waitingFor != "offline") {
                val attempt = (store.getMeta(RETRY_ATTEMPT_META) as? Number)?.toInt() ?: 0
                retryAfter = retryDelay(attempt)
                store.setMeta(RETRY_ATTEMPT_META, attempt + 1)
            }
        }
        onProgress("done", pushed)
        return Result(outcome, pushed, pulled, stoppedAt, waitingFor, notices, skipped, retryAfter)
    }
}
