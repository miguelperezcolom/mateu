package io.mateu.ijp.offline

/**
 * The change log (protocol.md §4, offline-sync.md §5.2): what was done here and not yet accepted by
 * the server, in order — a port of the shared engine's `changeLog.ts`. Pure: every function takes a
 * log and answers a new one (the store persists it).
 *
 *  - sent in order, one at a time, each with its `changeId` as `Idempotency-Key`;
 *  - a `rejected` / `conflict` head STOPS the log (what follows may depend on it);
 *  - an entry ever handed to the transport keeps its changeId and body for every retry (the server may
 *    have applied a timed-out send), so it is never coalesced into.
 *
 * Coalescing: update after create → the create with the newer record; update after update → one update
 * (changed fields merged, later wins, FIRST baseVersion kept); delete after create → both gone; delete
 * after update → a delete with the update's baseVersion. Never across an action entry.
 */
object ChangeLog {

    class Ids(val newId: () -> String, val now: () -> Long)

    data class NewChange(
        val dataset: String,
        val key: String,
        val op: String,
        val record: Row? = null,
        val changedFields: Row? = null,
        val baseVersion: Any? = null,
        val madeAt: Long? = null,
    )

    private fun nextSeq(log: List<LogEntry>): Long = (log.maxOfOrNull { it.seq } ?: 0) + 1

    fun appendChange(log: List<LogEntry>, change: NewChange, ids: Ids): List<LogEntry> {
        val madeAt = change.madeAt ?: ids.now()
        var last = log.indexOfLast { it.kind == "change" && it.dataset == change.dataset && it.key == change.key && it.isOpen }
        if (last >= 0 && log.subList(last + 1, log.size).any { it.kind == "action" }) last = -1
        val fresh = LogEntry(
            seq = nextSeq(log), changeId = ids.newId(), kind = "change", dataset = change.dataset, key = change.key,
            op = change.op, record = change.record,
            changedFields = if (change.op == "update") change.changedFields else null,
            baseVersion = change.baseVersion, madeAt = madeAt, status = "pending", attempts = 0,
        )
        val prev = if (last >= 0) log[last] else null
        if (prev == null || prev.status != "pending" || prev.attempts > 0 || prev.op == "delete" || change.op == "create") {
            return log + fresh
        }
        val out = log.toMutableList()
        if (change.op == "delete") {
            if (prev.op == "create") { out.removeAt(last); return out }
            out[last] = prev.copy(op = "delete", record = change.record, changedFields = null, madeAt = madeAt)
            return out
        }
        val changed = LinkedHashMap(prev.changedFields.orEmpty()).apply { putAll(change.changedFields.orEmpty()) }
        val record = change.record ?: LinkedHashMap(prev.record.orEmpty()).apply { putAll(change.changedFields.orEmpty()) }
        out[last] = if (prev.op == "create") prev.copy(record = record, madeAt = madeAt)
        else prev.copy(record = record, changedFields = changed, madeAt = madeAt)
        return out
    }

    fun appendAction(log: List<LogEntry>, action: Row, ids: Ids, dataset: String = "", key: String = ""): List<LogEntry> =
        log + LogEntry(seq = nextSeq(log), changeId = ids.newId(), kind = "action", dataset = dataset, key = key, madeAt = ids.now(), status = "pending", action = action)

    sealed class Next {
        data class Send(val entry: LogEntry) : Next()
        data class Blocked(val entry: LogEntry) : Next()
        object Empty : Next()
    }

    fun nextToSend(log: List<LogEntry>): Next {
        for (e in log) {
            if (e.status == "done" || e.status == "blocked") continue
            if (e.status == "pending" || e.status == "sending") return Next.Send(e)
            return Next.Blocked(e)
        }
        return Next.Empty
    }

    private fun update(log: List<LogEntry>, changeId: String, patch: (LogEntry) -> LogEntry) =
        log.map { if (it.changeId == changeId) patch(it) else it }

    fun markSending(log: List<LogEntry>, changeId: String) = update(log, changeId) { it.copy(status = "sending", attempts = it.attempts + 1) }
    fun backToPending(log: List<LogEntry>, changeId: String) = update(log, changeId) { it.copy(status = "pending") }
    fun markRejected(log: List<LogEntry>, changeId: String, error: Row?) = update(log, changeId) { it.copy(status = "rejected", error = error) }
    fun markConflict(log: List<LogEntry>, changeId: String, conflict: Row?) = update(log, changeId) { it.copy(status = "conflict", conflict = conflict) }

    /** Accepted: the entry leaves; later changes of the record stand on the answered version (and key). */
    fun applyAccepted(log: List<LogEntry>, changeId: String, newVersion: Any? = UNSET, newKey: String? = null): List<LogEntry> {
        val accepted = log.find { it.changeId == changeId } ?: return log.toList()
        return log.filter { it.changeId != changeId }.map {
            if (it.kind != "change" || it.dataset != accepted.dataset || it.key != accepted.key) it
            else it.copy(key = newKey ?: it.key, baseVersion = if (newVersion !== UNSET) newVersion else it.baseVersion)
        }
    }

    /** Marks "no version given" in [applyAccepted] (an action entry). */
    val UNSET = Any()

    fun blockDataset(log: List<LogEntry>, dataset: String) =
        log.map { if (it.kind == "change" && it.dataset == dataset && it.status != "done") it.copy(status = "blocked") else it }

    /** The user may hold the dataset again: its blocked changes wait to be sent, as they were made. */
    fun unblockDataset(log: List<LogEntry>, dataset: String) =
        log.map { if (it.dataset == dataset && it.status == "blocked") it.copy(status = "pending") else it }

    /** A NEW change (new changeId) at the same place: a merged / forced re-send, or a resolution. */
    fun replaceEntry(log: List<LogEntry>, changeId: String, ids: Ids, patch: (LogEntry) -> LogEntry): List<LogEntry> =
        update(log, changeId) { patch(it).copy(changeId = ids.newId(), status = "pending", attempts = 0, error = null, conflict = null) }

    fun retryEntry(log: List<LogEntry>, changeId: String) = update(log, changeId) { it.copy(status = "pending", error = null) }
    fun discardEntry(log: List<LogEntry>, changeId: String) = log.filter { it.changeId != changeId }
    fun discardRecord(log: List<LogEntry>, dataset: String, key: String) =
        log.filter { !(it.kind == "change" && it.dataset == dataset && it.key == key) }

    fun hasPendingFor(log: List<LogEntry>, dataset: String, key: String) =
        log.any { it.kind == "change" && it.dataset == dataset && it.key == key && it.isOpen }

    data class Counts(val pending: Int, val attention: Int)

    fun counts(log: List<LogEntry>) = Counts(
        log.count { it.status == "pending" || it.status == "sending" },
        log.count { it.status == "rejected" || it.status == "conflict" || it.status == "blocked" },
    )
}
