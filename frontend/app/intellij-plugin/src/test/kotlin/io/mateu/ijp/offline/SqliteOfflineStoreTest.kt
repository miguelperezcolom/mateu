package io.mateu.ijp.offline

import java.io.File
import java.nio.file.Files
import junit.framework.TestCase

/** The SQLite store (sqlite-jdbc, a real file): the port's contract, encryption at rest, the key check. */
class SqliteOfflineStoreTest : TestCase() {

    private lateinit var dir: File
    private val key = ByteArray(32) { it.toByte() }

    override fun setUp() { dir = Files.createTempDirectory("mateu-offline-test").toFile() }
    override fun tearDown() { dir.deleteRecursively() }

    fun testRecordsLogMetaAndIndexRoundTrip() {
        val store = SqliteOfflineStore.open(File(dir, "a.db"), key)
        store.setIndexFields("jobs", listOf("status"))
        store.putRecord(StoredRecord("jobs", "1", mapOf("id" to "1", "title" to "Fix pump", "status" to "OPEN", "cost" to 3.5), mapOf("id" to "1"), version = 3))
        store.putRecord(StoredRecord("jobs", "2", mapOf("id" to "2", "status" to "DONE"), null, localStatus = "pending", deleted = true))
        assertEquals(3, store.getRecord("jobs", "1")!!.version)
        assertEquals(3.5, store.getRecord("jobs", "1")!!.record["cost"])
        assertEquals(listOf("1"), store.getRecords("jobs", mapOf("status" to "OPEN")).map { it.key })
        assertEquals(emptyList<String>(), store.getRecords("jobs", mapOf("status" to "DONE")).map { it.key })
        assertEquals(listOf("2"), store.getRecords("jobs", mapOf("status" to "DONE"), includeDeleted = true).map { it.key })
        val e = LogEntry(1, "c1", "change", "jobs", "1", "update", mapOf("title" to "x"), mapOf("title" to "x"), 3, 7, "pending")
        store.writeLog(listOf(e))
        assertEquals(listOf(e), store.readLog())
        store.setCursor("jobs", "abc")
        assertEquals("abc", store.getCursor("jobs"))
        store.setMeta("m", mapOf("n" to 1))
        assertEquals(mapOf("n" to 1), store.getMeta("m"))
        store.setMeta("m", null)
        assertNull(store.getMeta("m"))
        store.clearDataset("jobs")
        assertTrue(store.getRecords("jobs", includeDeleted = true).isEmpty())
        store.close()
    }

    fun testATransactionRollsBackOnAThrowAndNestedCallsJoinIt() {
        val store = SqliteOfflineStore.open(File(dir, "b.db"), key)
        try {
            store.transaction {
                store.putRecord(StoredRecord("d", "1", mapOf("a" to 1), null))
                store.transaction { store.setCursor("d", "x") }
                error("boom")
            }
        } catch (e: IllegalStateException) { /* expected */ }
        assertNull(store.getRecord("d", "1"))
        assertNull(store.getCursor("d"))
        store.close()
    }

    fun testNoValueIsStoredInClearAndAnotherKeyIsRefused() {
        val file = File(dir, "c.db")
        val store = SqliteOfflineStore.open(file, key)
        store.setIndexFields("jobs", listOf("customer"))
        store.putRecord(StoredRecord("jobs", "1", mapOf("customer" to "SecretCustomerName"), mapOf("customer" to "SecretCustomerName")))
        store.writeLog(listOf(LogEntry(1, "c", "change", "jobs", "1", "update", mapOf("customer" to "SecretCustomerName"), null, null, 1, "pending")))
        store.close()
        val bytes = file.readBytes().toString(Charsets.ISO_8859_1)
        assertFalse("a record value is in clear", bytes.contains("SecretCustomerName"))
        val other = ByteArray(32) { 7 }
        try {
            SqliteOfflineStore.open(file, other)
            fail("another key opened the file")
        } catch (e: SqliteOfflineStore.WrongKeyException) { /* expected */ }
        // the file is untouched: the right key still reads it
        val again = SqliteOfflineStore.open(file, key)
        assertEquals("SecretCustomerName", again.getRecord("jobs", "1")!!.record["customer"])
        assertEquals(1, again.readLog().size)
        again.close()
    }

    fun testTheEngineRunsOnTheSqliteStore() {
        val store = SqliteOfflineStore.open(File(dir, "d.db"), key)
        val server = FakeOfflineServer().apply { put("1", "Fix pump", version = 3) }
        val jobs = OfflineDataset("jobs", "both", versionField = "version")
        SyncEngine(store, WireTransport(server::call), listOf(jobs)).run()
        LocalChanges.record(LocalChanges.Ports(store), jobs, LocalChanges.Change("update", "1", changedFields = mapOf("title" to "Fixed")))
        assertEquals("synced", SyncEngine(store, WireTransport(server::call), listOf(jobs)).run().outcome)
        assertEquals("Fixed", server.records["1"]!!["title"])
        assertEquals(4, (store.getRecord("jobs", "1")!!.version as Number).toInt())
        store.close()
    }
}
