package io.mateu.ijp.offline

import com.fasterxml.jackson.databind.ObjectMapper
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/**
 * The storage port (protocol.md §4 `OfflineStore`), synchronous: the desktop runs the engine on a
 * background thread. `getRecords` may PRE-filter with `equals` (an index hint); the engine always
 * runs [OfflineSearch] over what comes back. `transaction` is atomic: a throw leaves the store as it
 * was; a call made inside one (same thread) joins it.
 */
interface OfflineStore {
    fun getRecord(dataset: String, key: String): StoredRecord?
    fun getRecords(dataset: String, equals: Row? = null, includeDeleted: Boolean = false): List<StoredRecord>
    fun putRecord(record: StoredRecord)
    fun deleteRecord(dataset: String, key: String)
    fun clearDataset(dataset: String)
    fun getCursor(dataset: String): String?
    fun setCursor(dataset: String, cursor: String?)
    fun readLog(): List<LogEntry>
    fun writeLog(entries: List<LogEntry>)
    fun getMeta(key: String): Any?
    /** null removes the key */
    fun setMeta(key: String, value: Any?)
    fun <T> transaction(work: () -> T): T
    /** The pack's `indexFields` of a dataset (a store without an index ignores it). */
    fun setIndexFields(dataset: String, fields: List<String>) {}
    fun close() {}
}

/** The reference implementation (tests, and a session with nothing to keep). */
class InMemoryOfflineStore : OfflineStore {
    private val mapper = ObjectMapper()
    private var records = LinkedHashMap<Pair<String, String>, StoredRecord>()
    private var cursors = HashMap<String, String?>()
    private var log: List<LogEntry> = emptyList()
    private var meta = HashMap<String, Any?>()
    private val lock = ReentrantLock()

    @Suppress("UNCHECKED_CAST")
    private fun <T> copy(v: T): T = if (v == null) v else mapper.readValue(mapper.writeValueAsString(v), Any::class.java) as T

    override fun getRecord(dataset: String, key: String) = lock.withLock { records[dataset to key] }
    override fun getRecords(dataset: String, equals: Row?, includeDeleted: Boolean) = lock.withLock {
        records.values.filter { r ->
            r.dataset == dataset && (includeDeleted || !r.deleted) &&
                equals.orEmpty().all { (f, v) -> Merge.sameValue(r.record[f], v) }
        }
    }
    override fun putRecord(record: StoredRecord) = lock.withLock {
        records[record.dataset to record.key] = record.copy(record = copy(record.record), base = copy(record.base)); Unit
    }
    override fun deleteRecord(dataset: String, key: String) = lock.withLock { records.remove(dataset to key); Unit }
    override fun clearDataset(dataset: String) = lock.withLock { records.keys.removeIf { it.first == dataset }; Unit }
    override fun getCursor(dataset: String) = lock.withLock { cursors[dataset] }
    override fun setCursor(dataset: String, cursor: String?) = lock.withLock { cursors[dataset] = cursor }
    override fun readLog() = lock.withLock { log }
    override fun writeLog(entries: List<LogEntry>) = lock.withLock { log = entries.toList() }
    override fun getMeta(key: String) = lock.withLock { copy(meta[key]) }
    override fun setMeta(key: String, value: Any?) = lock.withLock { if (value == null) meta.remove(key) else meta[key] = copy(value); Unit }
    override fun <T> transaction(work: () -> T): T = lock.withLock {
        if (lock.holdCount > 1) return@withLock work()
        val before = listOf(LinkedHashMap(records), HashMap(cursors), log, HashMap(meta))
        try {
            work()
        } catch (e: Throwable) {
            @Suppress("UNCHECKED_CAST")
            run {
                records = before[0] as LinkedHashMap<Pair<String, String>, StoredRecord>
                cursors = before[1] as HashMap<String, String?>
                log = before[2] as List<LogEntry>
                meta = before[3] as HashMap<String, Any?>
            }
            throw e
        }
    }
}
