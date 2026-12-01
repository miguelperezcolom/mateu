package io.mateu.ijp.offline

import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpServer
import io.mateu.ijp.api.MateuApiClient
import io.mateu.ijp.plugin.SyncIndicator
import java.io.File
import java.net.InetSocketAddress
import java.nio.file.Files
import junit.framework.TestCase

/**
 * The whole desktop path over real HTTP: the plugin's [MateuApiClient] → [OwnerBoundOffline] →
 * [DesktopOffline] → an encrypted SQLite file, against a fake Mateu backend (a JDK HttpServer speaking
 * the sync endpoint): activation from the App shell, the first sync, the server going away, a listing
 * and a save answered on this computer, the server back, the change sent.
 */
class DesktopOfflineHttpTest : TestCase() {

    private val mapper = ObjectMapper()
    private val fake = FakeOfflineServer().apply {
        put("1", "Fix pump", version = 3)
        pack = linkedMapOf(
            "route" to "/jobs", "dataset" to "jobs", "templateId" to "__T__",
            "list" to linkedMapOf("fragments" to listOf(linkedMapOf("component" to linkedMapOf("id" to "null_l", "children" to listOf(linkedMapOf("id" to "jobs_crud", "metadata" to linkedMapOf("type" to "Crud"))))))),
            "edit" to linkedMapOf("fragments" to listOf(linkedMapOf("component" to linkedMapOf("id" to "e"), "state" to linkedMapOf<String, Any?>(),
                "attributes" to linkedMapOf("uploadTicket" to "old", "uploadUrl" to "/u")))),
            "searchable" to listOf("title"), "offlineActions" to listOf("search", "save", "edit", "view"),
        )
    }
    private var server: HttpServer? = null
    private var port = 0
    private lateinit var dir: File

    @Suppress("UNCHECKED_CAST")
    private fun start() {
        val s = HttpServer.create(InetSocketAddress("127.0.0.1", port), 0)
        s.createContext("/") { ex ->
            if (ex.requestMethod == "GET") { ex.sendResponseHeaders(404, -1); ex.close(); return@createContext }
            val body = mapper.readValue(ex.requestBody, Map::class.java) as Map<String, Any?>
            val actionId = body["actionId"]?.toString().orEmpty()
            val answer: Map<String, Any?> = if (actionId.isEmpty()) {
                if (body["consumedRoute"] == "_empty") mapOf("fragments" to listOf(mapOf("component" to mapOf("metadata" to mapOf("type" to "App", "offline" to true, "rootRoute" to "", "serverSideType" to "app.App")))))
                else mapOf("fragments" to emptyList<Any>())
            } else {
                val headers = ex.requestHeaders.entries.associate { it.key to it.value.first() }
                    .mapKeys { (k, _) -> if (k.equals(WireTransport.IDEMPOTENCY_HEADER, true)) WireTransport.IDEMPOTENCY_HEADER else k }
                fake.call(actionId, body["parameters"] as Map<String, Any?>? ?: emptyMap(), headers)
            }
            val bytes = mapper.writeValueAsBytes(answer)
            ex.sendResponseHeaders(200, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
        }
        s.start()
        port = s.address.port
        server = s
    }

    private fun stop() { server?.stop(0); server = null }

    override fun setUp() {
        dir = Files.createTempDirectory("mateu-offline-http").toFile()
        start()
    }

    override fun tearDown() {
        stop()
        dir.deleteRecursively()
    }

    fun testOfflineAndBackOverHttp() {
        val api = MateuApiClient("http://127.0.0.1:$port", "sid")
        val keys = HashMap<String, String>()
        val databases = OfflineDatabases(dir, object : OfflineDatabases.KeyStore {
            override fun get(account: String) = keys[account]
            override fun set(account: String, secret: String?) { if (secret == null) keys.remove(account) else keys[account] = secret }
        })
        val gate = OwnerBoundOffline(
            owner = { "anonymous" },
            make = { who, connectivity -> DesktopOffline(api, mapper, "ui1", who, { who }, databases, { null }, { _, _ -> }, File(dir, "files"), connectivity) },
            connectivity = Connectivity(api.baseUrl, probeSeconds = 3600),
        )
        api.offline = gate
        try {
            api.initialLoad("", emptyMap())
            val offline = gate.current!!
            assertTrue("not active: ${offline.session.status} keys=$keys files=${dir.listFiles()?.map { it.name }}", offline.session.active)
            offline.session.sync()
            assertEquals("Synced", SyncIndicator.text(offline.session.status, true, null, OfflineTexts(null)))
            assertTrue(File(dir, "ui1").listFiles()!!.any { it.name.endsWith(".db") })

            stop() // the backend goes away
            val search = api.runAction("/jobs", "", "search", null, "ux_main", mapOf("searchText" to "pump"), emptyMap(), emptyMap())
            assertEquals("1", search.path("fragments").path(0).path("data").path("jobs_crud").path("page").path("content").path(0).path("id").asText())
            assertFalse(offline.connectivity.online)
            val edit = api.runAction("/jobs/1/edit", "", "", null, "ux_main", emptyMap(), emptyMap(), emptyMap())
            assertFalse("a stale upload ticket is never offered offline", edit.toString().contains("uploadTicket"))
            api.runAction("/jobs/1/edit", "", "save", null, "ux_main", mapOf("id" to "1", "title" to "Fixed offline"), emptyMap(), emptyMap())
            assertEquals(1, offline.session.status.pending)
            assertEquals("1 pending", SyncIndicator.text(offline.session.status, true, null, OfflineTexts(null)))

            start() // back
            assertTrue(offline.connectivity.probeOnce())
            offline.connectivity.reachable()
            offline.session.sync()
            assertEquals("Fixed offline", fake.records["1"]!!["title"])
            assertEquals(0, offline.session.status.pending)
        } finally {
            gate.dispose()
        }
        // removing the UI deletes its databases and keys
        databases.deleteUi("ui1")
        assertFalse(File(dir, "ui1").exists())
        assertTrue(keys.isEmpty())
    }
}
