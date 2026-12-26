package io.mateu.ijp.offline

import java.util.concurrent.Executors
import junit.framework.TestCase

/** The server answers the sync of a session that is over: what this computer holds waits for its owner. */
class SignedOutManifestTest : TestCase() {

    private val server = FakeOfflineServer().apply { put("1", "Fix pump", version = 3) }
    private val store = InMemoryOfflineStore()
    private var signedOut: Any? = null
    private var over = false

    private val session = OfflineSession(OfflineSession.Ports(
        uiId = "ui1", owner = "ana", openStore = { store }, currentOwner = { "ana" }, online = { true },
        call = { _, action, parameters, headers ->
            when {
                !over -> server.call(action, parameters, headers)
                action == "_offline-manifest" -> mapOf("fragments" to listOf(mapOf("data" to mapOf("_offline_manifest" to
                    mapOf("datasets" to emptyList<Any>(), "routes" to emptyList<Any>(), "signedOut" to signedOut)))))
                else -> throw TransportException(401, "HTTP 401")
            }
        },
        scheduler = Executors.newSingleThreadScheduledExecutor(),
    ))

    private fun anaLeavesAChange() {
        session.activate(OfflineSession.AppTarget("", "app.App"), syncNow = false)
        session.sync()
        val ids = ChangeLog.Ids({ "c1" }, { 0L })
        store.writeLog(ChangeLog.appendChange(store.readLog(), ChangeLog.NewChange("jobs", "1", "update",
            mapOf("id" to "1", "title" to "Hers"), mapOf("title" to "Hers"), 3), ids))
        over = true
        session.sync()
    }

    fun testSignedOutKeepsTheRecordsAndTheChangeWhichGoesOnceTheyAreBack() {
        signedOut = true
        anaLeavesAChange()
        assertEquals(listOf("pending"), session.entries().map { it.status })
        assertEquals(1, store.getRecords("jobs").size)
        assertEquals("signInNeeded", session.status.lastOutcome)
        over = false
        session.sync()
        assertEquals("Hers", server.records["1"]!!["title"])
        assertEquals(0, session.pendingCount())
    }

    fun testADatasetNoLongerListedForSomebodySignedInIsStillTakenAway() {
        anaLeavesAChange()
        assertEquals(listOf("blocked"), session.entries().map { it.status })
        assertEquals(0, store.getRecords("jobs").size)
    }

    /** A copy 3.3.2 left: the manifest of an ended session had its change marked as not sendable. */
    private fun aBlockedChangeOfBefore() {
        session.activate(OfflineSession.AppTarget("", "app.App"), syncNow = false)
        store.writeLog(ChangeLog.blockDataset(ChangeLog.appendChange(emptyList(), ChangeLog.NewChange("jobs", "1", "update",
            mapOf("id" to "1", "title" to "Hers"), mapOf("title" to "Hers"), 3), ChangeLog.Ids({ "c1" }, { 0L })), "jobs"))
    }

    fun testAChangeBlockedByAnEarlierVersionGoesOnceItsOwnerIsBack() {
        aBlockedChangeOfBefore()
        signedOut = true
        over = true
        session.sync()
        assertEquals("not while nobody is signed in", listOf("blocked"), session.entries().map { it.status })
        over = false
        session.sync()
        assertEquals("Hers", server.records["1"]!!["title"])
        assertEquals(0, session.pendingCount())
    }

    fun testAChangeTheServerForbidsIsTriedOnceAndThenOnlyWhenAsked() {
        aBlockedChangeOfBefore()
        server.refusePush = true
        repeat(3) { session.sync() }
        assertEquals("pushes", 1, server.calls.count { it.actionId == "_offline-push" })
        assertEquals(listOf("blocked"), session.entries().map { it.status })
        server.refusePush = false
        session.retry("c1")
        session.sync()
        assertEquals("Hers", server.records["1"]!!["title"])
    }

    fun testABlockedChangeOfADatasetNoLongerListedStaysBlocked() {
        anaLeavesAChange()
        session.retry("c1")
        assertEquals(listOf("blocked"), session.entries().map { it.status })
        assertEquals(1, session.status.attention)
    }
}
