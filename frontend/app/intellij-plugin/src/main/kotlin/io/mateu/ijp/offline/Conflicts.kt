package io.mateu.ijp.offline

/**
 * An ASK conflict, shown and decided (offline-sync.md §6) — port of `conflicts.ts`: the change waits
 * in "Needs your attention" and opens as a RecordMerge (the user's value and the server's side by side)
 * built HERE from what the log kept; the decision becomes a NEW change on the server's current version.
 */
object Conflicts {
    const val RESOLVE_ACTION = "_offline-resolve"
    const val MINE = "mine"
    const val THEIRS = "theirs"

    /** The RecordMerge METADATA of a conflicted entry (null when it holds no conflict). */
    fun recordMerge(entry: LogEntry, local: StoredRecord?, texts: OfflineTexts, labels: Map<String, String> = emptyMap(), ignore: List<String> = emptyList()): Row? {
        if (entry.status != "conflict" || entry.conflict == null) return null
        val theirs = entry.conflict["current"].asRow().orEmpty()
        val base = local?.base
        val mine = entry.record ?: LinkedHashMap(base.orEmpty()).apply { putAll(entry.changedFields.orEmpty()) }
        val outcome = Merge.merge3(base, mine, theirs, ignore)
        val ids = (mine.keys + theirs.keys).distinct().filter { it !in ignore }
        val fields = ids.map { f ->
            linkedMapOf(
                "fieldId" to f, "label" to (labels[f] ?: f),
                "values" to listOf(mine[f], theirs[f]),
                "differs" to !Merge.sameValue(mine[f], theirs[f]),
                "chosen" to if (f in outcome.conflicts || f in outcome.fromMine) MINE else THEIRS,
            )
        }
        return linkedMapOf(
            "type" to "RecordMerge",
            "title" to texts["offlineConflictTitle"],
            "records" to listOf(linkedMapOf("id" to MINE, "label" to texts["offlineConflictMine"]), linkedMapOf("id" to THEIRS, "label" to texts["offlineConflictTheirs"])),
            "fields" to fields,
            "mergeActionId" to RESOLVE_ACTION,
            "mergeLabel" to texts["offlineConflictApply"],
            "parameters" to linkedMapOf("dataset" to entry.dataset, "key" to entry.key, "changeId" to entry.changeId),
            "differencesOnly" to true,
        )
    }

    /** The user decided: [merged] over the server's current value → a pending change on its version. */
    fun resolve(store: OfflineStore, changeId: String, merged: Row, ids: ChangeLog.Ids): LogEntry? = store.transaction {
        val log = store.readLog()
        val entry = log.find { it.changeId == changeId }
        if (entry == null || entry.status != "conflict") return@transaction null
        val theirs = entry.conflict?.get("current").asRow().orEmpty()
        val currentVersion = entry.conflict?.get("currentVersion")
        val record = LinkedHashMap(theirs).apply { putAll(merged) }
        val next = ChangeLog.replaceEntry(log, changeId, ids) {
            it.copy(op = if (it.op == "create") "update" else it.op, record = record, changedFields = Merge.changedFieldsBetween(theirs, record), baseVersion = currentVersion, forced = false)
        }
        store.writeLog(next)
        val local = store.getRecord(entry.dataset, entry.key)
        store.putRecord((local ?: StoredRecord(entry.dataset, entry.key, record, theirs)).copy(
            record = record, base = theirs, version = currentVersion, localStatus = "pending", serverChanged = false, serverRecord = null,
        ))
        next.find { it.seq == entry.seq }
    }

    /** The RecordMerge's own parameters (`_merged` + `changeId`). */
    fun resolveFromMerge(store: OfflineStore, parameters: Row, ids: ChangeLog.Ids): LogEntry? =
        resolve(store, parameters["changeId"]?.toString().orEmpty(), parameters["_merged"].asRow().orEmpty(), ids)
}
