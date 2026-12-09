package io.mateu.ijp.offline

import java.net.URLDecoder
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

/**
 * Files in UP/BOTH datasets (protocol.md §6) — port of `offlineFiles.ts`. A `fileFields` field holds,
 * on the device, `mateu-local-file:<id>?name=&type=&size=` until the sync uploads the bytes and puts the
 * `mateu-file:` value the server stored in its place.
 */
object OfflineFiles {
    const val LOCAL_FILE_SCHEME = "mateu-local-file:"
    const val STORED_FILE_SCHEME = "mateu-file:"
    const val FILE_TOO_LARGE = "This file is too large."
    const val FILE_NOT_ACCEPTED = "This type of file is not accepted."
    const val FILES_NOT_SUPPORTED = "Files cannot be uploaded from this device."
    const val FILE_NOT_UPLOADED = "The file could not be uploaded."

    /** The platform's side: it alone reads the bytes a local reference names. */
    interface Port {
        /** uploads the file and answers the `mateu-file:` value the server stored */
        fun upload(localRef: String, ticket: UploadTicket): String
        /** the file was synced: its bytes may go */
        fun release(localRef: String)
    }

    data class LocalFile(val id: String, val name: String? = null, val type: String? = null, val size: Long? = null)

    fun isLocalFileRef(v: Any?): Boolean = v is String && v.startsWith(LOCAL_FILE_SCHEME)

    private fun encode(s: String) = URLEncoder.encode(s, StandardCharsets.UTF_8).replace("+", "%20")
    private fun decode(s: String) = URLDecoder.decode(s.replace("+", "%2B"), StandardCharsets.UTF_8)

    fun localFileRef(f: LocalFile): String {
        val q = buildList {
            f.name?.let { add("name=${encode(it)}") }
            f.type?.let { add("type=${encode(it)}") }
            f.size?.let { add("size=$it") }
        }
        return LOCAL_FILE_SCHEME + encode(f.id) + if (q.isEmpty()) "" else "?" + q.joinToString("&")
    }

    fun parseLocalFileRef(v: Any?): LocalFile? {
        if (!isLocalFileRef(v)) return null
        val rest = (v as String).removePrefix(LOCAL_FILE_SCHEME)
        val q = rest.indexOf('?')
        var file = LocalFile(decode(if (q < 0) rest else rest.substring(0, q)))
        if (q >= 0) for (pair in rest.substring(q + 1).split('&')) {
            val eq = pair.indexOf('=')
            if (eq < 0) continue
            val value = decode(pair.substring(eq + 1))
            file = when (pair.substring(0, eq)) {
                "name" -> file.copy(name = value)
                "type" -> file.copy(type = value)
                "size" -> file.copy(size = value.toLongOrNull() ?: file.size)
                else -> file
            }
        }
        return file
    }

    private fun refsIn(v: Any?): List<String> = when {
        isLocalFileRef(v) -> listOf(v as String)
        v is List<*> -> v.filter(::isLocalFileRef).map { it as String }
        else -> emptyList()
    }

    data class FieldRef(val field: String, val ref: String)

    fun localRefsOf(e: LogEntry, fileFields: List<String>?): List<FieldRef> {
        if (e.kind != "change" || e.op == "delete" || fileFields.isNullOrEmpty()) return emptyList()
        val out = LinkedHashSet<FieldRef>()
        for (field in fileFields) for (ref in refsIn(e.record?.get(field)) + refsIn(e.changedFields?.get(field))) out += FieldRef(field, ref)
        return out.toList()
    }

    private fun replaced(v: Any?, uploaded: Map<String, String>): Any? = when {
        isLocalFileRef(v) -> uploaded[v] ?: v
        v is List<*> -> v.map { if (isLocalFileRef(it)) uploaded[it] ?: it else it }
        else -> v
    }

    fun withStoredFiles(row: Row?, fileFields: List<String>, uploaded: Map<String, String>): Row? {
        if (row == null) return null
        var out: LinkedHashMap<String, Any?>? = null
        for (field in fileFields) {
            if (!row.containsKey(field)) continue
            val next = replaced(row[field], uploaded)
            if (next != row[field]) { if (out == null) out = LinkedHashMap(row); out[field] = next }
        }
        return out ?: row
    }

    fun entryWithUploads(e: LogEntry, fileFields: List<String>, uploaded: Map<String, String>): LogEntry {
        val all = LinkedHashMap(e.uploaded.orEmpty()).apply { putAll(uploaded) }
        return e.copy(uploaded = all, record = withStoredFiles(e.record, fileFields, all), changedFields = e.changedFields?.let { withStoredFiles(it, fileFields, all) })
    }

    fun pendingFileCount(log: List<LogEntry>, dataset: String, field: String): Int = log
        .filter { it.dataset == dataset && it.status != "done" && it.status != "blocked" }
        .sumOf { e -> localRefsOf(e, listOf(field)).count { e.uploaded?.containsKey(it.ref) != true } }
}

/**
 * What the user does offline, written down: the record changed in the store AND the change in the log,
 * in ONE transaction (port of `localChanges.ts`).
 */
object LocalChanges {
    data class Change(val op: String, val key: String? = null, val record: Row? = null, val changedFields: Row? = null)

    class UnknownRecordException(key: String) : RuntimeException("No record $key on this device")

    class Ports(val store: OfflineStore, val newId: () -> String = UuidV7.SHARED::next, val now: () -> Long = System::currentTimeMillis)

    data class Recorded(val key: String, val entry: LogEntry?)

    fun record(ports: Ports, dataset: OfflineDataset, change: Change): Recorded {
        val store = ports.store
        val ids = ChangeLog.Ids(ports.newId, ports.now)
        return store.transaction {
            val log = store.readLog()
            if (change.op == "create") {
                val given = change.key ?: change.record?.get(dataset.key)
                val key = if (given == null || given == "") ids.newId() else given.toString()
                val record = LinkedHashMap(change.record.orEmpty()).apply { put(dataset.key, key) }
                store.putRecord(StoredRecord(dataset.name, key, record, null, localStatus = "pending"))
                val next = ChangeLog.appendChange(log, ChangeLog.NewChange(dataset.name, key, "create", record), ids)
                store.writeLog(next)
                return@transaction Recorded(key, next.last())
            }
            val key = change.key.orEmpty()
            val existing = store.getRecord(dataset.name, key) ?: throw UnknownRecordException(key)
            if (change.op == "delete") {
                val next = ChangeLog.appendChange(log, ChangeLog.NewChange(dataset.name, key, "delete", existing.record, baseVersion = existing.version), ids)
                if (existing.base == null) store.deleteRecord(dataset.name, key)
                else store.putRecord(existing.copy(deleted = true, localStatus = "pending"))
                store.writeLog(next)
                return@transaction Recorded(key, next.find { it.dataset == dataset.name && it.key == key && it.op == "delete" })
            }
            val record = LinkedHashMap(change.record ?: LinkedHashMap(existing.record).apply { putAll(change.changedFields.orEmpty()) })
            record[dataset.key] = existing.record[dataset.key] ?: key
            val changed = change.changedFields ?: Merge.changedFieldsBetween(existing.base ?: existing.record, record, listOf(dataset.key))
            store.putRecord(existing.copy(record = record, localStatus = "pending"))
            val next = ChangeLog.appendChange(log, ChangeLog.NewChange(dataset.name, key, "update", record, changed, existing.version), ids)
            store.writeLog(next)
            Recorded(key, next.lastOrNull { it.dataset == dataset.name && it.key == key })
        }
    }
}
