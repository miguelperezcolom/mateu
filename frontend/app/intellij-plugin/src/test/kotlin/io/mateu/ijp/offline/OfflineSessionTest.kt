package io.mateu.ijp.offline

import java.util.concurrent.Executors
import junit.framework.TestCase

/** The desktop session: activation, sync, local answers in the server's shape, owner guard, conflicts. */
class OfflineSessionTest : TestCase() {

    private val server = FakeOfflineServer().apply {
        put("1", "Fix pump", version = 3, extra = mapOf("status" to "OPEN", "customer" to "c1"))
        put("2", "Replace filter", version = 1, extra = mapOf("status" to "DONE", "customer" to "c2"))
        datasets = datasets + listOf(linkedMapOf("name" to "customers", "direction" to "down", "key" to "id"))
        pack = linkedMapOf(
            "route" to "/jobs", "dataset" to "jobs", "templateId" to "__T__",
            "list" to linkedMapOf("fragments" to listOf(linkedMapOf("component" to linkedMapOf("id" to "null_list", "type" to "ServerSide",
                "children" to listOf(linkedMapOf("id" to "jobs_crud", "metadata" to linkedMapOf("type" to "Crud"))))))),
            "view" to linkedMapOf("commands" to listOf(linkedMapOf("type" to "SetWindowTitle", "data" to "New job")),
                "fragments" to listOf(linkedMapOf("component" to linkedMapOf("id" to "c", "title" to "New job", "route" to "/jobs/__T__"), "state" to linkedMapOf<String, Any?>()))),
            "edit" to linkedMapOf("fragments" to listOf(linkedMapOf("component" to linkedMapOf("id" to "e",
                "children" to listOf(linkedMapOf("type" to "FormField", "fieldId" to "title", "required" to true, "label" to "Title"))), "state" to linkedMapOf<String, Any?>()))),
            "create" to linkedMapOf("fragments" to listOf(linkedMapOf("component" to linkedMapOf("id" to "n",
                "children" to listOf(linkedMapOf("type" to "FormField", "fieldId" to "title", "required" to true))), "state" to linkedMapOf<String, Any?>()))),
            "searchable" to listOf("title"),
            "filters" to listOf(linkedMapOf("fieldId" to "status", "dataType" to "string", "options" to listOf(mapOf("value" to "OPEN"), mapOf("value" to "DONE")))),
            "offlineActions" to listOf("search", "create", "save", "delete", "cancel-edit", "cancel-new", "edit", "view", "new"),
            "lookups" to linkedMapOf("customer" to linkedMapOf("dataset" to "customers", "labelField" to "name")),
        )
    }
    private var owner: String? = "ana"
    private var online = true
    private val store = InMemoryOfflineStore()
    private var opened = false
    private var seq = 0
    private val notices = ArrayList<String>()

    private val session = OfflineSession(OfflineSession.Ports(
        uiId = "ui1", owner = "ana",
        openStore = { create -> if (create || opened) store.also { opened = true } else null },
        call = { _, a, p, h -> server.call(a, p, h) },
        currentOwner = { owner },
        online = { online },
        notify = { text, _ -> notices += text },
        newId = { "id${++seq}" },
        scheduler = Executors.newSingleThreadScheduledExecutor(),
    ))

    private val shell: Row = mapOf("fragments" to listOf(mapOf("component" to mapOf("metadata" to mapOf("type" to "App", "offline" to true, "rootRoute" to "", "serverSideType" to "app.App")))))

    private fun rq(route: String, actionId: String = "", state: Row = emptyMap(), parameters: Row = emptyMap(), consumed: String = "") =
        OfflineSession.Request(route, consumed, actionId, null, "ux_main", state, parameters)

    private fun activated() {
        session.observe(rq("", consumed = "_empty"), shell)
        session.sync()
        // customers: a lookup dataset (served by the same fake: its pull answers the jobs; fine for labels)
        store.putRecord(StoredRecord("customers", "c1", mapOf("id" to "c1", "name" to "Acme"), mapOf("id" to "c1")))
    }

    fun testAnOfflineAppActivatesAndSyncsItsDatasets() {
        assertFalse(session.active)
        activated()
        assertTrue(session.active)
        assertEquals(2, store.getRecords("jobs").size)
        assertNotNull(session.packOf("/jobs/1/edit"))
        assertTrue(session.covers(rq("/jobs")))
        assertFalse(session.covers(rq("/elsewhere")))
        assertEquals("synced", session.status.lastOutcome)
    }

    @Suppress("UNCHECKED_CAST")
    fun testLoadsAndSearchAreAnsweredInTheServersShape() {
        activated()
        val list = session.answer(rq("/jobs"))!!
        assertEquals("ux_main_list", (list["fragments"].asRows()[0]["component"] as Row)["id"])
        val search = session.answer(rq("/jobs", "search", mapOf("searchText" to "pump", "status" to "OPEN")))!!
        val page = (search["fragments"].asRows()[0]["data"] as Row)["jobs_crud"].asRow()!!["page"].asRow()!!
        assertEquals(listOf("1"), (page["content"] as List<Row>).map { it["id"] })
        assertEquals(1, page["totalElements"])
        val view = session.answer(rq("/jobs/1"))!!
        val fragment = view["fragments"].asRows()[0]
        assertEquals("/jobs/1", (fragment["component"] as Row)["route"]) // the template id bound to the key
        assertEquals("Fix pump", (fragment["component"] as Row)["title"]) // titled by the record
        assertEquals("Fix pump", (fragment["state"] as Row)["title"])
        assertEquals("Acme", (fragment["data"] as Row)["customer-label"]) // a lookup labelled from its dataset
        assertNull(session.answer(rq("/jobs/9"))!!["fragments"].asRows().firstOrNull())
    }

    fun testWritesOfflineBecomeChangesThatSyncLater() {
        activated()
        online = false
        val save = session.answer(rq("/jobs/1/edit", "save", mapOf("id" to "1", "title" to "Fixed", "status" to "OPEN")))!!
        assertEquals("MarkAsClean", save["commands"].asRows()[1]["type"])
        assertEquals("/1", save["fragments"].asRows()[0]["state"].asRow()!!["_route"])
        val invalid = session.answer(rq("/jobs/new", "create", mapOf("title" to "")))!!
        assertEquals("error", invalid["messages"].asRows()[0]["variant"])
        val created = session.answer(rq("/jobs/new", "create", mapOf("title" to "New one")))!!
        val newKey = created["commands"].asRows()[0]["data"].toString().removePrefix("/jobs/")
        session.answer(rq("/jobs", "delete", mapOf("crud_selected_items" to listOf(mapOf("id" to "2")))))
        assertEquals(3, session.status.pending)
        val marked = session.answer(rq("/jobs", "search"))!!
        @Suppress("UNCHECKED_CAST")
        val rows = (marked["fragments"].asRows()[0]["data"] as Row)["jobs_crud"].asRow()!!["page"].asRow()!!["content"] as List<Row>
        assertEquals(setOf("1", newKey), rows.map { it["id"] }.toSet()) // the deleted one is hidden
        assertEquals("pending", rows.first { it["id"] == "1" }["_mateuNotSynced"])
        assertEquals("Needs a connection", session.answer(rq("/jobs/1", "approve"))!!["messages"].asRows()[0]["title"])
        online = true
        val result = session.sync()!!
        assertEquals("synced", result.outcome)
        assertEquals("Fixed", server.records["1"]!!["title"])
        assertEquals("New one", server.records[newKey]!!["title"])
        assertNull(server.records["2"])
        assertEquals(0, session.status.pending)
        assertTrue(notices.any { it.contains("3") })
    }

    fun testNothingIsSentAsSomeoneElse() {
        activated()
        session.answer(rq("/jobs/1/edit", "save", mapOf("id" to "1", "title" to "Fixed")))
        owner = "bob"
        val pushesBefore = server.calls.size
        assertEquals("signInNeeded", session.sync()!!.outcome)
        assertEquals(pushesBefore, server.calls.size)
    }

    fun testAConflictIsResolvedThroughTheMergeScreensAction() {
        activated()
        session.answer(rq("/jobs/1/edit", "save", mapOf("id" to "1", "title" to "Mine")))
        server.put("1", "Theirs", version = 9)
        assertEquals("stopped", session.sync()!!.outcome)
        assertEquals(1, session.status.attention)
        val entry = session.entries().single()
        val view = session.conflictView(entry.changeId)!!
        assertEquals("Title", (view["fields"] as List<*>).map { it as Row }.single { it["fieldId"] == "title" }["label"])
        assertTrue(session.covers(rq("", Conflicts.RESOLVE_ACTION)))
        session.answer(rq("", Conflicts.RESOLVE_ACTION, parameters = mapOf("changeId" to entry.changeId, "_merged" to mapOf("title" to "Agreed"))))
        assertEquals("synced", session.sync()!!.outcome)
        assertEquals("Agreed", server.records["1"]!!["title"])
    }

    fun testDiscardGivesTheRecordItsServerValueBackAndRevocationWipes() {
        activated()
        session.answer(rq("/jobs/1/edit", "save", mapOf("id" to "1", "title" to "Mine")))
        session.discard(session.entries().single().changeId)
        assertEquals("Fix pump", store.getRecord("jobs", "1")!!.record["title"])
        server.datasets = emptyList()
        server.routes = emptyList()
        session.sync()
        assertTrue(store.getRecords("jobs").isEmpty())
        assertNull(session.packOf("/jobs"))
    }

    fun testTheOfflineLineAndTheShellKeptForOffline() {
        activated()
        assertTrue(session.offlineLine()!!.startsWith("Offline"))
        assertNotNull(session.answer(rq("", consumed = "_empty")))
        val fresh = OfflineSession(OfflineSession.Ports("ui1", "ana", { _ -> store }, { _, a, p, h -> server.call(a, p, h) }, currentOwner = { "ana" }, online = { false }))
        assertTrue("an earlier activation resumes offline", fresh.resume())
        assertNotNull(fresh.answer(rq("/jobs")))
        fresh.close()
    }

    override fun tearDown() {
        session.close()
    }

    fun testWhileTheUiStaysOpenItSyncsAgainOnItsOwn() {
        val periodic = OfflineSession(OfflineSession.Ports(
            uiId = "ui2", owner = "ana",
            openStore = { _ -> InMemoryOfflineStore() },
            call = { _, a, p, h -> server.call(a, p, h) },
            currentOwner = { "ana" },
            online = { online },
            scheduler = Executors.newSingleThreadScheduledExecutor(),
            periodicSyncMs = 40,
        ))
        fun pulls() = server.calls.count { it.actionId == "_offline-pull" }
        try {
            periodic.observe(rq("", consumed = "_empty"), shell)
            periodic.sync()
            val first = pulls()
            Thread.sleep(250)
            assertTrue("a periodic sync ran (${pulls()} pulls, $first after the first)", pulls() > first)
            online = false
            Thread.sleep(80)
            val before = pulls()
            Thread.sleep(200)
            assertEquals("nothing is tried while offline", before, pulls())
        } finally {
            periodic.close()
        }
        online = true
        val closed = pulls()
        Thread.sleep(150)
        assertEquals("a closed session never syncs", closed, pulls())
    }
}
