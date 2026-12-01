package io.mateu.ijp.offline

import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import java.security.SecureRandom
import java.sql.Connection
import java.sql.ResultSet
import java.util.Base64
import java.util.concurrent.locks.ReentrantLock
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.concurrent.withLock

/**
 * The offline store on SQLite (sqlite-jdbc) — the database of ONE UI and ONE owner, in the IDE's config
 * dir ([OfflineDatabases]). Same schema as React Native's `sqliteOfflineStore.ts` (protocol.md §5):
 *
 *   records(dataset, key, json, base_json, version, local_status, deleted, server_changed, server_json)
 *   idx(dataset, key, field, value)   — the pack's `indexFields`
 *   log(seq, json)                    — the change log, in order
 *   meta(k, v)                        — cursors (`cursor.<dataset>`), lastSyncedAt, packs, …
 *
 * ENCRYPTION AT REST (the desktop's answer to the phone's SQLCipher; a SQLCipher build of sqlite-jdbc
 * is not on Maven Central under a licence we can bundle): every VALUE column — a record, its base and
 * server copies, its version, each log entry, each meta value — is AES-256-GCM with a fresh 12-byte IV
 * (`base64(iv ‖ ciphertext)`); an index value is an HMAC-SHA256 of the value under a key derived from
 * the same secret, so `equals` lookups still work and no value is in clear. Dataset names, record keys
 * and meta keys stay in clear (they are ids). The 32-byte key is random, kept in the IDE's credential
 * store (PasswordSafe: Keychain / KWallet / KeePass) by [OfflineDatabases], never on disk next to the file.
 * A key that does not open the file (lost, another machine) is refused at open ([KEY_CHECK]): the file
 * is left untouched, never read as empty.
 */
class SqliteOfflineStore private constructor(private val connection: Connection, key: ByteArray) : OfflineStore {

    class WrongKeyException(file: String) : RuntimeException("The offline data of $file cannot be opened with this key")

    private val mapper = ObjectMapper()
    private val lock = ReentrantLock()
    private val aes = SecretKeySpec(key, "AES")
    private val macKey = SecretKeySpec(Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); doFinal("mateu-offline-index".toByteArray()) }, "HmacSHA256")
    private val random = SecureRandom()
    private var indexFields = HashMap<String, List<String>>()

    companion object {
        const val SCHEMA_VERSION = 1
        private const val KEY_CHECK = "keyCheck"
        private val SCHEMA = listOf(
            """CREATE TABLE IF NOT EXISTS records (
              dataset TEXT NOT NULL, key TEXT NOT NULL, json TEXT NOT NULL, base_json TEXT, version TEXT,
              local_status TEXT NOT NULL DEFAULT 'clean', deleted INTEGER NOT NULL DEFAULT 0,
              server_changed INTEGER NOT NULL DEFAULT 0, server_json TEXT,
              PRIMARY KEY (dataset, key))""",
            "CREATE TABLE IF NOT EXISTS idx (dataset TEXT NOT NULL, key TEXT NOT NULL, field TEXT NOT NULL, value TEXT)",
            "CREATE INDEX IF NOT EXISTS idx_lookup ON idx (dataset, field, value)",
            "CREATE INDEX IF NOT EXISTS idx_record ON idx (dataset, key)",
            "CREATE TABLE IF NOT EXISTS log (seq INTEGER PRIMARY KEY, json TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)",
        )

        /** Opens (creating when missing) the database at [file] with the 32-byte [key]. */
        fun open(file: File, key: ByteArray): SqliteOfflineStore {
            require(key.size == 32) { "an offline key is 32 bytes" }
            file.parentFile?.mkdirs()
            // the plugin's classloader holds the driver: register it explicitly (DriverManager only
            // sees drivers of the caller's loader through ServiceLoader on the system classpath)
            val driver = org.sqlite.JDBC()
            val connection = driver.connect("jdbc:sqlite:" + file.absolutePath, java.util.Properties())
                ?: error("sqlite-jdbc refused ${file.name}")
            val store = SqliteOfflineStore(connection, key)
            try {
                store.init()
            } catch (e: Throwable) {
                runCatching { connection.close() }
                throw e
            }
            return store
        }

        /** An in-memory database (tests). */
        fun inMemory(key: ByteArray = ByteArray(32).also(SecureRandom()::nextBytes)): SqliteOfflineStore {
            val connection = org.sqlite.JDBC().connect("jdbc:sqlite::memory:", java.util.Properties())!!
            return SqliteOfflineStore(connection, key).also { it.init() }
        }
    }

    private fun init() {
        connection.createStatement().use { st -> SCHEMA.forEach(st::execute) }
        connection.createStatement().use { st -> st.executeQuery("SELECT k, v FROM meta WHERE k LIKE 'indexFields.%'").use { rs ->
            while (rs.next()) {
                val fields = runCatching { dec(rs.getString(2)).asStrings() }.getOrNull() ?: continue
                indexFields[rs.getString(1).removePrefix("indexFields.")] = fields
            }
        } }
        val check = rawMeta(KEY_CHECK)
        if (check == null) {
            if (hasRows()) throw WrongKeyException("this database") // data with no check: not ours to read
            setMeta(KEY_CHECK, "mateu-offline")
            setMeta("schemaVersion", SCHEMA_VERSION)
        } else if (runCatching { dec(check) }.getOrNull() != "mateu-offline") {
            throw WrongKeyException("this database")
        }
    }

    private fun hasRows(): Boolean = connection.createStatement().use { st ->
        st.executeQuery("SELECT (SELECT COUNT(*) FROM records) + (SELECT COUNT(*) FROM log)").use { it.next() && it.getLong(1) > 0 }
    }

    private fun rawMeta(k: String): String? = query("SELECT v FROM meta WHERE k = ?", k) { if (it.next()) it.getString(1) else null }

    // ── cipher ────────────────────────────────────────────────────────────────────────────

    private fun enc(value: Any?): String? {
        if (value == null) return null
        val iv = ByteArray(12).also(random::nextBytes)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, aes, GCMParameterSpec(128, iv)) }
        val ct = cipher.doFinal(mapper.writeValueAsBytes(value))
        return Base64.getEncoder().encodeToString(iv + ct)
    }

    private fun dec(text: String?): Any? {
        if (text == null) return null
        val bytes = Base64.getDecoder().decode(text)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, aes, GCMParameterSpec(128, bytes, 0, 12))
        }
        return mapper.readValue(cipher.doFinal(bytes, 12, bytes.size - 12), Any::class.java)
    }

    private fun indexValue(value: Any?): String {
        val canonical = when (value) {
            null -> "null"
            is Number -> "n:" + OfflineSearch.jsNumberText(value)
            else -> mapper.writeValueAsString(value)
        }
        return Base64.getEncoder().encodeToString(Mac.getInstance("HmacSHA256").run { init(macKey); doFinal(canonical.toByteArray()) })
    }

    // ── jdbc helpers ──────────────────────────────────────────────────────────────────────

    private fun <T> query(sql: String, vararg params: Any?, read: (ResultSet) -> T): T = lock.withLock {
        connection.prepareStatement(sql).use { ps ->
            params.forEachIndexed { i, p -> ps.setObject(i + 1, p) }
            ps.executeQuery().use(read)
        }
    }

    private fun exec(sql: String, vararg params: Any?) = lock.withLock {
        connection.prepareStatement(sql).use { ps ->
            params.forEachIndexed { i, p -> ps.setObject(i + 1, p) }
            ps.executeUpdate()
        }
        Unit
    }

    private fun toStored(rs: ResultSet) = StoredRecord(
        dataset = rs.getString("dataset"),
        key = rs.getString("key"),
        record = dec(rs.getString("json")).asRow().orEmpty(),
        base = dec(rs.getString("base_json")).asRow(),
        version = dec(rs.getString("version")),
        localStatus = rs.getString("local_status"),
        deleted = rs.getInt("deleted") != 0,
        serverChanged = rs.getInt("server_changed") != 0,
        serverRecord = dec(rs.getString("server_json")).asRow(),
    )

    // ── the port ──────────────────────────────────────────────────────────────────────────

    override fun setIndexFields(dataset: String, fields: List<String>) {
        val next = fields.toSortedSet().toList()
        if (next == indexFields[dataset].orEmpty()) return
        transaction {
            indexFields[dataset] = next
            setMeta("indexFields.$dataset", next)
            exec("DELETE FROM idx WHERE dataset = ?", dataset)
            for (r in getRecords(dataset, includeDeleted = true)) writeIndex(r)
        }
    }

    override fun getRecord(dataset: String, key: String): StoredRecord? =
        query("SELECT * FROM records WHERE dataset = ? AND key = ?", dataset, key) { if (it.next()) toStored(it) else null }

    override fun getRecords(dataset: String, equals: Row?, includeDeleted: Boolean): List<StoredRecord> {
        val indexed = indexFields[dataset].orEmpty()
        val sql = StringBuilder("SELECT r.* FROM records r WHERE r.dataset = ?")
        val params = arrayListOf<Any?>(dataset)
        if (!includeDeleted) sql.append(" AND r.deleted = 0")
        val rest = ArrayList<Pair<String, Any?>>()
        for ((field, value) in equals.orEmpty()) {
            if (field in indexed) {
                sql.append(" AND EXISTS (SELECT 1 FROM idx i WHERE i.dataset = r.dataset AND i.key = r.key AND i.field = ? AND i.value = ?)")
                params += field; params += indexValue(value)
            } else rest += field to value
        }
        sql.append(" ORDER BY r.rowid")
        val out = query(sql.toString(), *params.toTypedArray()) { rs -> buildList { while (rs.next()) add(toStored(rs)) } }
        return if (rest.isEmpty()) out else out.filter { r -> rest.all { (f, v) -> Merge.sameValue(r.record[f], v) } }
    }

    override fun putRecord(record: StoredRecord) = transaction {
        exec(
            """INSERT INTO records (dataset, key, json, base_json, version, local_status, deleted, server_changed, server_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT (dataset, key) DO UPDATE SET json = excluded.json, base_json = excluded.base_json,
                 version = excluded.version, local_status = excluded.local_status, deleted = excluded.deleted,
                 server_changed = excluded.server_changed, server_json = excluded.server_json""",
            record.dataset, record.key, enc(record.record), enc(record.base), enc(record.version), record.localStatus,
            if (record.deleted) 1 else 0, if (record.serverChanged) 1 else 0, enc(record.serverRecord),
        )
        writeIndex(record)
    }

    private fun writeIndex(record: StoredRecord) {
        val fields = indexFields[record.dataset].orEmpty()
        if (fields.isEmpty()) return
        exec("DELETE FROM idx WHERE dataset = ? AND key = ?", record.dataset, record.key)
        for (f in fields) exec("INSERT INTO idx (dataset, key, field, value) VALUES (?, ?, ?, ?)", record.dataset, record.key, f, indexValue(record.record[f]))
    }

    override fun deleteRecord(dataset: String, key: String) = transaction {
        exec("DELETE FROM records WHERE dataset = ? AND key = ?", dataset, key)
        exec("DELETE FROM idx WHERE dataset = ? AND key = ?", dataset, key)
    }

    override fun clearDataset(dataset: String) = transaction {
        exec("DELETE FROM records WHERE dataset = ?", dataset)
        exec("DELETE FROM idx WHERE dataset = ?", dataset)
    }

    override fun getCursor(dataset: String): String? = getMeta("cursor.$dataset")?.toString()
    override fun setCursor(dataset: String, cursor: String?) = setMeta("cursor.$dataset", cursor)

    override fun readLog(): List<LogEntry> = query("SELECT json FROM log ORDER BY seq") { rs ->
        buildList { while (rs.next()) add(LogEntry.of(dec(rs.getString(1)).asRow().orEmpty())) }
    }

    override fun writeLog(entries: List<LogEntry>) = transaction {
        exec("DELETE FROM log")
        for (e in entries) exec("INSERT INTO log (seq, json) VALUES (?, ?)", e.seq, enc(e.toMap()))
    }

    override fun getMeta(key: String): Any? = dec(rawMeta(key))

    override fun setMeta(key: String, value: Any?) {
        if (value == null) exec("DELETE FROM meta WHERE k = ?", key)
        else exec("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", key, enc(value))
    }

    override fun <T> transaction(work: () -> T): T = lock.withLock {
        if (lock.holdCount > 1) return@withLock work()
        val indexBefore = HashMap(indexFields)
        connection.autoCommit = false
        try {
            val out = work()
            connection.commit()
            out
        } catch (e: Throwable) {
            runCatching { connection.rollback() }
            indexFields = indexBefore
            throw e
        } finally {
            connection.autoCommit = true
        }
    }

    override fun close() = lock.withLock { runCatching { connection.close() }; Unit }
}
