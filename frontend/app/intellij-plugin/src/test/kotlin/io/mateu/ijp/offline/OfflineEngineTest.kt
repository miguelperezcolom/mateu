package io.mateu.ijp.offline

import junit.framework.TestCase

/** The change log, merge, uuid v7 and the sync engine against a fake versioned server. */
class OfflineEngineTest : TestCase() {

    private var clock = 1_000_000L
    private var seq = 0
    private val ids = ChangeLog.Ids({ "c${++seq}" }, { clock })

    // ── change log ──────────────────────────────────────────────────────────────────────

    fun testUpdatesCoalesceKeepingTheFirstBaseVersion() {
        var log = ChangeLog.appendChange(emptyList(), ChangeLog.NewChange("d", "k", "update", mapOf("a" to 1), mapOf("a" to 1), 3), ids)
        log = ChangeLog.appendChange(log, ChangeLog.NewChange("d", "k", "update", mapOf("a" to 1, "b" to 2), mapOf("b" to 2), 4), ids)
        assertEquals(1, log.size)
        assertEquals(3, log[0].baseVersion)
        assertEquals(mapOf("a" to 1, "b" to 2), log[0].changedFields)
    }

    fun testDeleteAfterCreateDropsBothAndNeverAcrossAnAction() {
        var log = ChangeLog.appendChange(emptyList(), ChangeLog.NewChange("d", "k", "create", mapOf("id" to "k")), ids)
        log = ChangeLog.appendChange(log, ChangeLog.NewChange("d", "k", "delete"), ids)
        assertTrue(log.isEmpty())
        log = ChangeLog.appendChange(emptyList(), ChangeLog.NewChange("d", "k", "update", changedFields = mapOf("a" to 1)), ids)
        log = ChangeLog.appendAction(log, mapOf("actionId" to "x"), ids)
        log = ChangeLog.appendChange(log, ChangeLog.NewChange("d", "k", "update", changedFields = mapOf("a" to 2)), ids)
        assertEquals(3, log.size)
    }

    fun testASentEntryIsNeverCoalescedInto() {
        var log = ChangeLog.appendChange(emptyList(), ChangeLog.NewChange("d", "k", "update", changedFields = mapOf("a" to 1)), ids)
        log = ChangeLog.backToPending(ChangeLog.markSending(log, log[0].changeId), log[0].changeId)
        log = ChangeLog.appendChange(log, ChangeLog.NewChange("d", "k", "update", changedFields = mapOf("a" to 2)), ids)
        assertEquals(2, log.size)
    }

    fun testARejectedHeadBlocksAndBlockedEntriesAreSkipped() {
        var log = ChangeLog.appendChange(emptyList(), ChangeLog.NewChange("x", "1", "update"), ids)
        log = ChangeLog.appendChange(log, ChangeLog.NewChange("d", "2", "update"), ids)
        log = ChangeLog.blockDataset(log, "x")
        assertEquals("2", (ChangeLog.nextToSend(log) as ChangeLog.Next.Send).entry.key)
        log = ChangeLog.markRejected(log, log[1].changeId, null)
        assertTrue(ChangeLog.nextToSend(log) is ChangeLog.Next.Blocked)
        assertEquals(ChangeLog.Counts(0, 2), ChangeLog.counts(log))
    }

    fun testTheLogEntryKeepsTheEnginesJsonShape() {
        val e = LogEntry(1, "c", "change", "d", "k", "update", mapOf("a" to 1), mapOf("a" to 1), 3, 5, "pending", uploaded = mapOf("r" to "v"))
        assertEquals(e, LogEntry.of(e.toMap()))
        assertEquals("1970-01-01T00:00:00.005Z", e.toWire().madeAt)
    }

    // ── merge, uuid ─────────────────────────────────────────────────────────────────────

    fun testThreeWayMerge() {
        val out = Merge.merge3(mapOf("a" to 1, "b" to 1, "c" to 1), mapOf("a" to 2, "b" to 1, "c" to 3), mapOf("a" to 1, "b" to 5, "c" to 4))
        assertEquals(mapOf("a" to 2, "b" to 5, "c" to 4), out.merged)
        assertEquals(listOf("c"), out.conflicts)
        assertEquals(listOf("a"), out.fromMine)
        assertTrue(Merge.sameValue(3, 3.0))
    }

    fun testUuidV7IsMonotonicAndCarriesItsTime() {
        var t = 1_700_000_000_000L
        val gen = UuidV7(now = { t })
        val a = gen.next(); val b = gen.next()
        t -= 5
        val c = gen.next()
        assertTrue(UuidV7.isUuidV7(a))
        assertTrue(a < b && b < c)
        assertEquals(1_700_000_000_000L, UuidV7.timeOf(a))
    }

    // ── sync engine ─────────────────────────────────────────────────────────────────────

    private val jobs = OfflineDataset("jobs", "both", conflicts = "ask", versionField = "version")

    private fun engine(store: OfflineStore, server: FakeOfflineServer, datasets: List<OfflineDataset> = listOf(jobs), files: OfflineFiles.Port? = null) =
        SyncEngine(store, WireTransport(server::call), datasets, now = { clock }, newId = { "n${++seq}" }, files = files)

    fun testPullsThenPushesAnEditOnTheRecordsVersion() {
        val server = FakeOfflineServer().apply { put("1", "Fix pump", version = 3) }
        val store = InMemoryOfflineStore()
        assertEquals("synced", engine(store, server).run().outcome)
        assertEquals(3, store.getRecord("jobs", "1")!!.version)
        LocalChanges.record(LocalChanges.Ports(store, { "chg-1" }, { clock }), jobs, LocalChanges.Change("update", "1", changedFields = mapOf("title" to "Fix the pump")))
        val result = engine(store, server).run()
        assertEquals(1, result.pushed)
        assertEquals("Fix the pump", server.records["1"]!!["title"])
        assertEquals("chg-1", server.calls.first { it.actionId == "_offline-push" }.headers[WireTransport.IDEMPOTENCY_HEADER])
        val local = store.getRecord("jobs", "1")!!
        assertEquals("clean", local.localStatus)
        assertEquals(4, (local.version as Number).toInt())
        assertTrue(store.readLog().isEmpty())
    }

    fun testARejectionStopsTheLogInOrder() {
        val server = FakeOfflineServer()
        val store = InMemoryOfflineStore()
        val p = LocalChanges.Ports(store, { "k${++seq}" }, { clock })
        LocalChanges.record(p, jobs, LocalChanges.Change("create", record = mapOf("title" to "")))
        LocalChanges.record(p, jobs, LocalChanges.Change("create", record = mapOf("title" to "Ok")))
        val result = engine(store, server).run()
        assertEquals("stopped", result.outcome)
        assertEquals(0, result.pushed)
        assertEquals("Required", result.stoppedAt!!.error!!["fieldErrors"].asRow()!!["title"])
        assertEquals(1, server.calls.count { it.actionId == "_offline-push" })
        assertTrue(server.records.isEmpty())
    }

    fun testAnAskConflictWaitsForTheUserAndTheResolutionIsSentOnTheCurrentVersion() {
        val server = FakeOfflineServer().apply { put("1", "Fix pump", version = 1) }
        val store = InMemoryOfflineStore()
        engine(store, server).run()
        LocalChanges.record(LocalChanges.Ports(store, { "chg-a" }, { clock }), jobs, LocalChanges.Change("update", "1", changedFields = mapOf("title" to "Mine")))
        server.put("1", "Theirs", version = 2)
        val result = engine(store, server).run()
        assertEquals("stopped", result.outcome)
        val entry = store.readLog().single()
        assertEquals("conflict", entry.status)
        assertEquals("conflict", store.getRecord("jobs", "1")!!.localStatus)
        val view = Conflicts.recordMerge(entry, store.getRecord("jobs", "1"), OfflineTexts(null), ignore = listOf("id", "version"))!!
        assertEquals(Conflicts.RESOLVE_ACTION, view["mergeActionId"])
        assertEquals("mine", (view["fields"] as List<Row>).single { it["fieldId"] == "title" }["chosen"])
        Conflicts.resolveFromMerge(store, mapOf("changeId" to entry.changeId, "_merged" to mapOf("title" to "Ours")), ChangeLog.Ids({ "chg-b" }, { clock }))
        assertEquals("synced", engine(store, server).run().outcome)
        assertEquals("Ours", server.records["1"]!!["title"])
        assertEquals(3, server.records["1"]!!["version"])
    }

    fun testServerWinsDropsTheChangeAndClientWinsResendsOnce() {
        val server = FakeOfflineServer().apply { put("1", "A", version = 1) }
        val store = InMemoryOfflineStore()
        val sw = jobs.copy(conflicts = "serverWins")
        engine(store, server, listOf(sw)).run()
        LocalChanges.record(LocalChanges.Ports(store, { "s1" }, { clock }), sw, LocalChanges.Change("update", "1", changedFields = mapOf("title" to "Mine")))
        server.put("1", "Theirs", version = 2)
        val r = engine(store, server, listOf(sw)).run()
        assertTrue(r.notices.any { it is SyncEngine.Notice.Discarded })
        assertEquals("Theirs", store.getRecord("jobs", "1")!!.record["title"])

        val cw = jobs.copy(conflicts = "clientWins")
        LocalChanges.record(LocalChanges.Ports(store, { "w1" }, { clock }), cw, LocalChanges.Change("update", "1", changedFields = mapOf("title" to "Mine")))
        server.put("1", "Theirs again", version = 7)
        assertEquals("synced", engine(store, server, listOf(cw)).run().outcome)
        assertEquals("Mine", server.records["1"]!!["title"])
        // the re-send carried a NEW change id
        val keys = server.calls.filter { it.actionId == "_offline-push" }.map { it.headers[WireTransport.IDEMPOTENCY_HEADER] }
        assertEquals(keys.size, keys.toSet().size)
    }

    fun testMergeFieldsMergesFieldsOnlyOneSideChanged() {
        val server = FakeOfflineServer().apply { put("1", "A", version = 1, extra = mapOf("customer" to "Acme")) }
        val store = InMemoryOfflineStore()
        val mf = jobs.copy(conflicts = "mergeFields")
        engine(store, server, listOf(mf)).run()
        LocalChanges.record(LocalChanges.Ports(store, { "m1" }, { clock }), mf, LocalChanges.Change("update", "1", changedFields = mapOf("title" to "Mine")))
        server.put("1", "A", version = 2, extra = mapOf("customer" to "Globex"))
        val r = engine(store, server, listOf(mf)).run()
        assertEquals("synced", r.outcome)
        assertTrue(r.notices.any { it is SyncEngine.Notice.Merged })
        assertEquals("Mine", server.records["1"]!!["title"])
        assertEquals("Globex", server.records["1"]!!["customer"])
    }

    fun testAConnectionFailureWaitsWithTheSameChangeIdAndBacksOff() {
        val server = FakeOfflineServer().apply { put("1", "A") }
        val store = InMemoryOfflineStore()
        engine(store, server).run()
        LocalChanges.record(LocalChanges.Ports(store, { "same" }, { clock }), jobs, LocalChanges.Change("update", "1", changedFields = mapOf("title" to "B")))
        server.offline = true
        val r = engine(store, server).run()
        assertEquals("waiting", r.outcome)
        assertEquals("offline", r.waitingFor)
        assertNull(r.retryAfterMs) // offline: wait for the connection
        server.offline = false
        server.busy = true
        assertEquals(30_000L, engine(store, server).run().retryAfterMs)
        assertEquals(60_000L, engine(store, server).run().retryAfterMs)
        assertEquals(600_000L, SyncEngine.retryDelay(9))
        server.busy = false
        assertEquals("synced", engine(store, server).run().outcome)
        assertEquals(listOf("same"), server.calls.filter { it.actionId == "_offline-push" }.map { it.headers[WireTransport.IDEMPOTENCY_HEADER] }.distinct())
        assertEquals(0, store.getMeta(SyncEngine.RETRY_ATTEMPT_META))
    }

    fun testAForbiddenDatasetIsWipedAndItsChangesBlocked() {
        val server = FakeOfflineServer().apply { put("1", "A") }
        val store = InMemoryOfflineStore()
        engine(store, server).run()
        LocalChanges.record(LocalChanges.Ports(store, { "f1" }, { clock }), jobs, LocalChanges.Change("update", "1", changedFields = mapOf("title" to "B")))
        server.forbidden += "jobs"
        val r = engine(store, server).run()
        assertTrue(r.notices.any { it is SyncEngine.Notice.Blocked })
        assertTrue(store.getRecords("jobs").isEmpty())
        assertEquals("blocked", store.readLog().single().status)
    }

    fun testAPullKeepsAPendingRecordAndFlagsTheServersMove() {
        val server = FakeOfflineServer().apply { put("1", "A", version = 1); put("2", "B") }
        val store = InMemoryOfflineStore()
        engine(store, server).run()
        LocalChanges.record(LocalChanges.Ports(store, { "p1" }, { clock }), jobs, LocalChanges.Change("update", "1", changedFields = mapOf("title" to "Mine")))
        server.put("1", "Theirs", version = 2)
        server.records.remove("2")
        // pull only (the push is refused as a conflict, the pull still runs)
        engine(store, server).run()
        val r1 = store.getRecord("jobs", "1")!!
        assertEquals("Mine", r1.record["title"])
        assertTrue(r1.serverChanged)
        assertNull(store.getRecord("jobs", "2")) // the reset dropped what the server no longer has
    }

    fun testFilesAreUploadedBeforeThePushAndWrittenBackIntoTheEntry() {
        val server = FakeOfflineServer().apply { validateTitle = false }
        val store = InMemoryOfflineStore()
        val insp = OfflineDataset("inspections", "up", canCreateOffline = true, fileFields = listOf("photo"))
        val released = ArrayList<String>()
        val files = object : OfflineFiles.Port {
            override fun upload(localRef: String, ticket: UploadTicket): String { server.uploads++; return "mateu-file:42?name=a.jpg" }
            override fun release(localRef: String) { released += localRef }
        }
        val ref = OfflineFiles.localFileRef(OfflineFiles.LocalFile("abc", "a.jpg", "image/jpeg", 3))
        assertEquals("abc", OfflineFiles.parseLocalFileRef(ref)!!.id)
        LocalChanges.record(LocalChanges.Ports(store, { "i1" }, { clock }), insp, LocalChanges.Change("create", record = mapOf("photo" to ref)))
        val r = engine(store, server, listOf(insp), files).run()
        assertEquals("synced", r.outcome)
        assertEquals(1, server.uploads)
        assertEquals("mateu-file:42?name=a.jpg", server.records["i1"]!!["photo"])
        assertEquals(listOf(ref), released)
        assertNull(store.getRecord("inspections", "i1")) // UP, not keepAfterPush: forgotten once accepted
        // without the platform's port a local reference is refused here, never sent
        LocalChanges.record(LocalChanges.Ports(store, { "i2" }, { clock }), insp, LocalChanges.Change("create", record = mapOf("photo" to ref)))
        val refused = engine(store, server, listOf(insp)).run()
        assertEquals(OfflineFiles.FILES_NOT_SUPPORTED, refused.stoppedAt!!.error!!["message"])
    }
}
