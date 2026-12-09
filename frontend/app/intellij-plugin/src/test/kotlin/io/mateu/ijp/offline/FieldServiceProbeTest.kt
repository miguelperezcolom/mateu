package io.mateu.ijp.offline

import com.fasterxml.jackson.databind.ObjectMapper
import io.mateu.ijp.api.MateuApiClient
import java.io.File
import java.nio.file.Files
import junit.framework.TestCase

/**
 * End to end against the REAL demo backend (`demo/demo-field-service`, port 8690): runs only when
 * `MATEU_OFFLINE_PROBE=http://localhost:8690` is set (it needs the app running). The plugin's own
 * client + engine + encrypted SQLite: activation from the shell, the first sync (manifest, packs,
 * pulls), a work order changed while "offline" and sent at the next sync, a conflict made by another
 * device resolved through `_offline-resolve`, and the YAML Parts catalogue answered from the copy.
 */
class FieldServiceProbeTest : TestCase() {

    fun testTheDemoEndToEnd() {
        val base = System.getenv("MATEU_OFFLINE_PROBE") ?: return // not running: nothing to probe
        val dir = Files.createTempDirectory("mateu-offline-probe").toFile()
        val mapper = ObjectMapper()
        val api = MateuApiClient(base, "probe-" + System.nanoTime())
        val keys = HashMap<String, String>()
        val databases = OfflineDatabases(dir, object : OfflineDatabases.KeyStore {
            override fun get(account: String) = keys[account]
            override fun set(account: String, secret: String?) { if (secret == null) keys.remove(account) else keys[account] = secret }
        })
        val gate = OwnerBoundOffline(
            owner = { "anonymous" },
            make = { who, c -> DesktopOffline(api, mapper, "probe", who, { who }, databases, { null }, { t, _ -> println("[probe] notice: $t") }, File(dir, "files"), c) },
            connectivity = Connectivity(base, probeSeconds = 3600),
        )
        api.offline = gate
        api.restInterceptor = gate::interceptRest
        val report = StringBuilder()
        fun step(text: String) { report.append(text).append('\n'); println("[probe] $text") }
        try {
            api.initialLoad("", emptyMap())
            val offline = gate.current!!
            val session = offline.session
            assertTrue("the shell declares offline data", session.active)
            val first = session.sync()!!
            step("first sync: ${first.outcome}, pulled ${first.pulled}, skipped ${first.skipped}")
            assertEquals("synced", first.outcome)
            val wo = session.datasetOf("work-orders")!!

            // ── offline: the listing, a record, a save ───────────────────────────────────
            offline.connectivity.unreachable()
            val list = api.runAction("/workOrders", "", "search", null, "ux_main", emptyMap(), emptyMap(), emptyMap())
            val rows = list.findValues("content").firstOrNull { it.isArray && it.size() > 0 } ?: error("no rows offline: $list")
            val first0 = rows[0]
            val key = first0.path("id").asText()
            step("offline listing: ${rows.size()} work orders (first $key)")
            val view = api.runAction("/workOrders/$key", "", "", null, "ux_main", emptyMap(), emptyMap(), emptyMap())
            assertTrue("the record page answered offline", view.path("fragments").size() > 0)
            val record = mapper.convertValue(first0, Map::class.java).filterKeys { it != "_rowNumber" }.mapKeys { it.key.toString() }
            val saved = api.runAction("/workOrders/$key/edit", "", "save", null, "ux_main", record + mapOf("title" to "Desktop offline edit"), emptyMap(), emptyMap())
            step("offline save: ${saved.path("messages").path(0).path("text").asText()}")
            assertEquals(1, session.status.pending)

            // ── back online: the change is sent ───────────────────────────────────────────
            offline.connectivity.reachable()
            val second = session.sync()!!
            step("sync after the offline edit: ${second.outcome}, pushed ${second.pushed}")
            assertEquals(1, second.pushed)
            val pulled = WireTransport({ a, p, h -> mapper.convertValue(api.runActionWithHeaders("", "", a, "io.mateu.demo.fieldservice.Shell", "probe", emptyMap(), emptyMap(), p, h), Map::class.java) as Row })
                .pull(wo.name, null, 500).upserts.first { it["id"] == key }
            assertEquals("Desktop offline edit", pulled["title"])
            step("server now has title='${pulled["title"]}' version=${pulled["version"]}")

            // ── a conflict: another device changes it while this one is offline ──────────
            offline.connectivity.unreachable()
            api.runAction("/workOrders/$key/edit", "", "save", null, "ux_main", record + mapOf("title" to "Mine (desktop)", "version" to pulled["version"]), emptyMap(), emptyMap())
            val other = WireTransport({ a, p, h -> mapper.convertValue(api.runActionWithHeaders("", "", a, "io.mateu.demo.fieldservice.Shell", "other-device", emptyMap(), emptyMap(), p, h), Map::class.java) as Row })
            val theirs = other.push(wo.name, WireChange(key, "update", LinkedHashMap(pulled).apply { put("title", "Theirs (phone)") }, mapOf("title" to "Theirs (phone)"), pulled["version"],
                java.time.Instant.now().toString(), UuidV7.SHARED.next()), UuidV7.SHARED.next())
            step("the other device's change: $theirs")
            offline.connectivity.reachable()
            val third = session.sync()!!
            step("sync with the conflict: ${third.outcome}, attention ${session.status.attention}")
            assertEquals("stopped", third.outcome)
            val entry = session.entries().single { it.status == "conflict" }
            val merge = session.conflictView(entry.changeId)!!
            step("RecordMerge fields: ${(merge["fields"] as List<*>).map { (it as Map<*, *>)["fieldId"] }}")
            api.runAction("", "", Conflicts.RESOLVE_ACTION, null, "ux_main", emptyMap(), emptyMap(),
                mapOf("changeId" to entry.changeId, "_merged" to mapOf("title" to "Agreed after a conflict")))
            val fourth = session.sync()!!
            step("sync after resolving: ${fourth.outcome}, pushed ${fourth.pushed}")
            assertEquals("synced", fourth.outcome)
            val after = other.pull(wo.name, null, 500).upserts.first { it["id"] == key }
            assertEquals("Agreed after a conflict", after["title"])
            step("server now has title='${after["title"]}' version=${after["version"]}")

            // ── the YAML Parts catalogue (REST sources) answered from the copy ────────────
            if (session.datasetOf("parts") != null) {
                offline.connectivity.unreachable()
                val parts = gate.interceptRest(RestSources.Call("parts", "GET", mapOf("searchText" to "", "page" to 0, "size" to 50))) { error("must not go online") }
                step("parts offline: ${parts.toString().take(160)}")
                assertTrue(parts.toString().contains("id"))
                offline.connectivity.reachable()
            }
            println("[probe] REPORT\n$report")
        } finally {
            gate.dispose()
            dir.deleteRecursively()
        }
    }
}
