package io.mateu.ijp.offline

/**
 * The wire shapes of design/offline/protocol.md §2 and the engine's own records, the Kotlin twins of
 * the shared engine's `types.ts`. Kept as plain data with explicit `toMap` / `of` conversions (the
 * plugin has jackson-databind but not its Kotlin module), and stored in the database in exactly the
 * JSON shape the TypeScript engine and React Native use.
 */

@Suppress("UNCHECKED_CAST")
internal fun Any?.asRow(): Row? = (this as? Map<String, Any?>)

@Suppress("UNCHECKED_CAST")
internal fun Any?.asRows(): List<Row> = (this as? List<*>)?.mapNotNull { it as? Map<String, Any?> }.orEmpty()

internal fun Any?.asStrings(): List<String> = (this as? List<*>)?.mapNotNull { it?.toString() }.orEmpty()

internal fun Row.str(key: String): String? = this[key]?.toString()

internal fun Row.bool(key: String): Boolean = this[key] == true

/** The REST sources a YAML page's dataset is read and written through (protocol.md §7). */
data class RestBinding(
    val list: String,
    val record: String? = null,
    val create: String? = null,
    val update: String? = null,
    val delete: String? = null,
    val searchable: List<String> = emptyList(),
) {
    companion object {
        fun of(m: Row?): RestBinding? = m?.str("list")?.let {
            RestBinding(it, m.str("record"), m.str("create"), m.str("update"), m.str("delete"), m["searchable"].asStrings())
        }
    }
}

/** One dataset of `_offline-manifest`. */
data class OfflineDataset(
    val name: String,
    val direction: String,
    val key: String = "id",
    val conflicts: String = "ask",
    val keepForSeconds: Long? = null,
    val keepAfterPush: Boolean = false,
    val wipeOnSignOut: Boolean = false,
    val canCreateOffline: Boolean = false,
    val fileFields: List<String> = emptyList(),
    val preload: String = "always",
    val estimatedRecords: Long? = null,
    val versionField: String? = null,
    val rest: RestBinding? = null,
) {
    val pulls: Boolean get() = direction.lowercase() == "down" || direction.lowercase() == "both"

    companion object {
        fun of(m: Row): OfflineDataset = OfflineDataset(
            name = m.str("name").orEmpty(),
            direction = m.str("direction") ?: "both",
            key = m.str("key")?.ifBlank { null } ?: "id",
            conflicts = m.str("conflicts") ?: "ask",
            keepForSeconds = (m["keepForSeconds"] as? Number)?.toLong(),
            keepAfterPush = m.bool("keepAfterPush"),
            wipeOnSignOut = m.bool("wipeOnSignOut"),
            canCreateOffline = m.bool("canCreateOffline"),
            fileFields = m["fileFields"].asStrings(),
            preload = m.str("preload") ?: "always",
            estimatedRecords = (m["estimatedRecords"] as? Number)?.toLong(),
            versionField = m.str("versionField"),
            rest = RestBinding.of(m["rest"].asRow()),
        )
    }
}

data class OfflineManifest(
    val datasets: List<OfflineDataset>,
    val routes: List<Pair<String, String>>,
    /** nobody is signed in and something was left out for it: what isn't listed waits, it isn't revoked */
    val signedOut: Boolean = false,
) {
    companion object {
        /** From `data._offline_manifest` (routes as route → dataset). */
        fun of(m: Row): OfflineManifest = OfflineManifest(
            m["datasets"].asRows().map(OfflineDataset::of),
            m["routes"].asRows().map { (it.str("route").orEmpty()) to (it.str("dataset").orEmpty()) },
            m["signedOut"] == true,
        )
    }
}

/** The `change` of `_offline-push`. */
data class WireChange(
    val key: String,
    val op: String,
    val record: Row?,
    val changedFields: Row?,
    val baseVersion: Any?,
    val madeAt: String,
    val changeId: String,
) {
    fun toMap(): Row = linkedMapOf(
        "key" to key, "op" to op, "record" to record, "changedFields" to changedFields,
        "baseVersion" to baseVersion, "madeAt" to madeAt, "changeId" to changeId,
    )
}

sealed class PushResult {
    data class Accepted(val newVersion: Any?, val stored: Row?) : PushResult()
    data class Rejected(val message: String?, val fieldErrors: Map<String, String>?) : PushResult()
    data class Conflict(val current: Row?, val currentVersion: Any?) : PushResult()

    companion object {
        fun of(m: Row): PushResult = when (m.str("result")) {
            "accepted" -> Accepted(m["newVersion"], m["stored"].asRow())
            "conflict" -> Conflict(m["current"].asRow(), m["currentVersion"])
            else -> Rejected(m.str("message"), m["fieldErrors"].asRow()?.mapValues { it.value?.toString().orEmpty() })
        }
    }
}

/** `data._offline_pull`. `versionFieldGiven` tells an absent `versionField` from a null one. */
data class PullPage(
    val upserts: List<Row>,
    val deletedKeys: List<String>,
    val nextCursor: String?,
    val more: Boolean,
    val resetRequired: Boolean,
    val versionField: String?,
    val versionFieldGiven: Boolean,
) {
    companion object {
        fun of(m: Row) = PullPage(
            m["upserts"].asRows(), m["deletedKeys"].asStrings(), m.str("nextCursor"), m.bool("more"),
            m.bool("resetRequired"), m.str("versionField"), m.containsKey("versionField"),
        )
    }
}

/** `data._offline_upload_ticket`. */
data class UploadTicket(val uploadUrl: String, val ticket: String, val maxBytes: Long?, val accept: String?, val direct: Boolean) {
    companion object {
        fun of(m: Row) = UploadTicket(m.str("uploadUrl").orEmpty(), m.str("ticket").orEmpty(), (m["maxBytes"] as? Number)?.toLong(), m.str("accept"), m.bool("direct"))
    }
}

/** One entry of the change log (protocol.md §4) — the same JSON as the TypeScript engine's `LogEntry`. */
data class LogEntry(
    val seq: Long,
    val changeId: String,
    val kind: String,
    val dataset: String,
    val key: String,
    val op: String? = null,
    val record: Row? = null,
    val changedFields: Row? = null,
    val baseVersion: Any? = null,
    val madeAt: Long,
    val status: String,
    val attempts: Int = 0,
    val forced: Boolean = false,
    val error: Row? = null,
    val conflict: Row? = null,
    val action: Row? = null,
    val uploaded: Map<String, String>? = null,
) {
    val isOpen get() = status != "done"

    fun toMap(): Row {
        val m = linkedMapOf<String, Any?>(
            "seq" to seq, "changeId" to changeId, "kind" to kind, "dataset" to dataset, "key" to key,
            "madeAt" to madeAt, "status" to status, "attempts" to attempts,
        )
        op?.let { m["op"] = it }
        if (kind == "change") { m["record"] = record; m["changedFields"] = changedFields; m["baseVersion"] = baseVersion }
        if (forced) m["forced"] = true
        error?.let { m["error"] = it }
        conflict?.let { m["conflict"] = it }
        action?.let { m["action"] = it }
        uploaded?.let { m["uploaded"] = it }
        return m
    }

    fun toWire(): WireChange = WireChange(
        key, op ?: "update", record, changedFields, baseVersion,
        java.time.Instant.ofEpochMilli(madeAt).toString(), changeId,
    )

    companion object {
        fun of(m: Row) = LogEntry(
            seq = (m["seq"] as? Number)?.toLong() ?: 0,
            changeId = m.str("changeId").orEmpty(),
            kind = m.str("kind") ?: "change",
            dataset = m.str("dataset").orEmpty(),
            key = m.str("key").orEmpty(),
            op = m.str("op"),
            record = m["record"].asRow(),
            changedFields = m["changedFields"].asRow(),
            baseVersion = m["baseVersion"],
            madeAt = (m["madeAt"] as? Number)?.toLong() ?: 0,
            status = m.str("status") ?: "pending",
            attempts = (m["attempts"] as? Number)?.toInt() ?: 0,
            forced = m.bool("forced"),
            error = m["error"].asRow(),
            conflict = m["conflict"].asRow(),
            action = m["action"].asRow(),
            uploaded = m["uploaded"].asRow()?.mapValues { it.value?.toString().orEmpty() },
        )
    }
}

/** A record as the device keeps it: the current value plus the server version it was edited from. */
data class StoredRecord(
    val dataset: String,
    val key: String,
    val record: Row,
    /** the last value the server sent (null: created here, not yet accepted) */
    val base: Row?,
    val version: Any? = null,
    /** clean | pending | rejected | conflict */
    val localStatus: String = "clean",
    val deleted: Boolean = false,
    val serverChanged: Boolean = false,
    val serverRecord: Row? = null,
)

/** `data._offline_pack`, kept as the map the server sent (the templates are UIIncrements). */
class OfflinePack(val raw: Row) {
    val route: String get() = raw.str("route").orEmpty()
    val dataset: String get() = raw.str("dataset").orEmpty()
    val templateId: String get() = raw.str("templateId") ?: "__mateu_offline_record__"
    val titleField: String? get() = raw.str("titleField")
    val list: Any? get() = raw["list"]
    val view: Any? get() = raw["view"]
    val edit: Any? get() = raw["edit"]
    val create: Any? get() = raw["create"]
    val searchable: List<String>? get() = (raw["searchable"] as? List<*>)?.map { it.toString() }
    val filters: List<Row> get() = raw["filters"].asRows()
    val offlineActions: List<String> get() = raw["offlineActions"].asStrings()
    val indexFields: List<String> get() = raw["indexFields"].asStrings()
    val fieldTypes: Map<String, String> get() = raw["fieldTypes"].asRow()?.mapValues { it.value.toString() }.orEmpty()
    val lookups: Row get() = raw["lookups"].asRow().orEmpty()
}

data class OfflineLookup(val dataset: String, val labelField: String? = null, val searchable: List<String>? = null)
