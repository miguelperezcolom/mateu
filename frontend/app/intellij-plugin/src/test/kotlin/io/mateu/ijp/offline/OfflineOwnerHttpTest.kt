package io.mateu.ijp.offline

import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpServer
import io.mateu.ijp.api.MateuApiClient
import io.mateu.ijp.auth.OidcSessions
import io.mateu.ijp.auth.SessionBoundTokens
import java.io.File
import java.net.InetSocketAddress
import java.nio.file.Files
import java.util.Base64
import java.util.Collections
import java.util.concurrent.Executors
import junit.framework.TestCase

/**
 * A change made offline is sent only as whoever made it, over real HTTP and with the plugin's own token
 * store ([OidcSessions]): what counts is whose token each request carries.
 */
class OfflineOwnerHttpTest : TestCase() {

    private val mapper = ObjectMapper()
    private val fake = FakeOfflineServer().apply { put("1", "Fix pump", version = 3) }
    private lateinit var server: HttpServer
    private lateinit var dir: File
    private lateinit var gate: OwnerBoundOffline
    private lateinit var api: MateuApiClient

    /** (action, who the token says) of every request that arrived */
    private val seen = Collections.synchronizedList(ArrayList<Pair<String, String?>>())
    /** what happens when a request arrives, before its answer; true = it is answered 401 */
    private var onArrival: (action: String, who: String?) -> Boolean = { _, _ -> false }

    private val key = OidcSessions.SessionKey.of("https://ui", "https://idp", "client")
    private val sessions = OidcSessions(object : OidcSessions.SecretStore {
        override fun get(account: String): String? = null
        override fun set(account: String, secret: String?) = Unit
    })
    /** what the settings say now; an open UI keeps what they said when it started */
    private var scope: String? = SCOPE
    private lateinit var owner: () -> String?

    private fun tokenOf(who: String, n: Int = 1): String {
        val enc = Base64.getUrlEncoder().withoutPadding()
        return "h." + enc.encodeToString("""{"iss":"https://idp","sub":"$who","n":$n}""".toByteArray()) + ".s"
    }

    private fun whoOf(authorization: String?): String? = if (authorization?.startsWith("Bearer opaque-") == true) authorization.removePrefix("Bearer ")
        else authorization?.split('.')?.getOrNull(1)?.let { mapper.readTree(Base64.getUrlDecoder().decode(it)).path("sub").asText() }

    private fun signIn(who: String, n: Int = 1) = sessions.rememberAccessToken(key, tokenOf(who, n))

    @Suppress("UNCHECKED_CAST")
    override fun setUp() {
        dir = Files.createTempDirectory("mateu-offline-owner").toFile()
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.executor = Executors.newCachedThreadPool()
        server.createContext("/") { ex ->
            val body = mapper.readValue(ex.requestBody, Map::class.java) as Map<String, Any?>
            val actionId = body["actionId"]?.toString().orEmpty()
            val who = whoOf(ex.requestHeaders.getFirst("Authorization"))
            seen += actionId to who
            if (onArrival(actionId, who)) { ex.sendResponseHeaders(401, -1); ex.close(); return@createContext }
            val answer: Map<String, Any?> = if (actionId.isEmpty())
                mapOf("fragments" to listOf(mapOf("component" to mapOf("metadata" to mapOf("type" to "App", "offline" to true, "rootRoute" to "", "serverSideType" to "app.App")))))
            else fake.call(actionId, body["parameters"] as Map<String, Any?>? ?: emptyMap(), ex.requestHeaders.getFirst("Idempotency-Key")?.let { mapOf(WireTransport.IDEMPOTENCY_HEADER to it) } ?: emptyMap())
            val bytes = mapper.writeValueAsBytes(answer)
            ex.sendResponseHeaders(200, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
        }
        server.start()
        open()
    }

    private val keys = HashMap<String, String>()

    /** The UI starts (MateuProjectService.boot), with the plugin's own credentials of an open UI. */
    private fun open(boundToPerson: Boolean = false) {
        val backend = "https://ui"
        // what MateuAuthService does with a 401: drop the refused token, and go on with the one there is
        val tokens = SessionBoundTokens(backend, { backend }, scope, { sessions.accessToken(key) },
            { _, rejected -> sessions.evict(key, rejected); sessions.accessToken(key) != null },
            signInFor = if (boundToPerson) ({ sessions.signInOf(key) }) else null)
        api = MateuApiClient("http://127.0.0.1:${server.address.port}", "sid", tokenProvider = tokens)
        val databases = OfflineDatabases(dir, object : OfflineDatabases.KeyStore {
            override fun get(account: String) = keys[account]
            override fun set(account: String, secret: String?) { if (secret == null) keys.remove(account) else keys[account] = secret }
        })
        owner = { DesktopOffline.ownerOf(tokens.accessToken(), tokens.sessionScope()) }
        gate = OwnerBoundOffline(
            owner = { owner() },
            make = { who, connectivity -> DesktopOffline(api, mapper, "ui1", who, { owner() }, databases, { null }, { _, _ -> }, File(dir, "files"), connectivity) },
            connectivity = Connectivity(api.baseUrl, probeSeconds = 3600),
        )
        api.offline = gate
    }

    override fun tearDown() {
        gate.dispose()
        server.stop(0)
        dir.deleteRecursively()
    }

    /** Ana's copy, with one change waiting: an `offline = QUEUE` action and nothing else. */
    private fun anaLeavesAChange(): OfflineSession {
        signIn("ana")
        api.initialLoad("", emptyMap())
        val session = gate.current!!.session
        session.sync()
        assertTrue(session.enqueueAction(linkedMapOf("route" to "/jobs/1", "consumedRoute" to "", "actionId" to "approve", "serverSideType" to null,
            "initiatorComponentId" to "ux_main", "componentState" to mapOf("id" to "1"), "parameters" to emptyMap<String, Any?>()), "k1", "Approve"))
        seen.clear()
        return session
    }

    private fun approvals() = seen.filter { it.first == "approve" }.map { it.second }

    fun testAChangeRefusedWith401IsNotSentAgainAsWhoeverSignedInMeanwhile() {
        val session = anaLeavesAChange()
        onArrival = { action, who -> (action == "approve" && who == "ana").also { if (it) signIn("bernat") } }
        session.sync()
        assertEquals(listOf<String?>("ana"), approvals())
        assertEquals(1, session.pendingCount())
        assertEquals("signInNeeded", session.status.lastOutcome)
    }

    fun testAChangeRefusedWith401IsSentAgainWithTheSamePersonsNewToken() {
        val session = anaLeavesAChange()
        var refused = false
        onArrival = { action, _ -> (action == "approve" && !refused).also { if (it) { refused = true; signIn("ana", 2) } } }
        session.sync()
        assertEquals(listOf<String?>("ana", "ana"), approvals())
        assertEquals(0, session.pendingCount())
    }

    /** The plugin reads the owner through [OwnerCache]: nobody is remembered past another sign-in. */
    fun testAChangeIsNotSentAsSomebodyElseRightAfterTheySignIn() {
        val read = owner
        owner = OwnerCache(held = read, compute = read)::get
        val session = anaLeavesAChange()
        signIn("bernat")
        session.sync()
        assertEquals(emptyList<Pair<String, String?>>(), seen)
        assertEquals(1, session.pendingCount())
    }

    /** What the next person does goes nowhere near the copy of the one before. */
    fun testWhatIsDoneAfterAnotherSignInIsNotKeptInThePreviousPersonsCopy() {
        val read = owner
        owner = OwnerCache(held = read, compute = read)::get
        anaLeavesAChange()
        signIn("bernat")
        assertFalse(gate.enqueueAction(linkedMapOf("actionId" to "approve"), "k2", "Approve"))
        signIn("ana", 2)
        assertEquals(listOf("k1"), gate.refresh()!!.session.entries().map { it.changeId })
    }

    /** The access token is gone, can't be renewed now, and the plugin still knows who it was. */
    fun testWithNoTokenNothingIsAskedOrSentForThePersonRemembered() {
        val session = anaLeavesAChange()
        sessions.rememberAccessToken(key, null)
        owner = { session.owner }
        session.sync()
        assertEquals(emptyList<Pair<String, String?>>(), seen)
        assertEquals(1, session.entries().count { it.status == "pending" })
        signIn("ana", 2)
        session.sync()
        assertEquals(listOf<String?>("ana"), approvals())
    }

    fun testAFileIsUploadedOnlyWithItsOwnersToken() {
        signIn("bernat")
        val bytes = LocalFileBytes(File(dir, "f")).apply { write("f1", byteArrayOf(1)) }
        val ana = DesktopOffline.ownerOf(tokenOf("ana"), SCOPE)
        val port = DesktopFilesPort(api, bytes) { DesktopOffline.ownerOf(it, SCOPE) == ana }
        val ref = OfflineFiles.localFileRef(OfflineFiles.LocalFile("f1", "f1.bin", "application/octet-stream", 1))
        val ticket = UploadTicket.of(linkedMapOf("uploadUrl" to "/mateu/v3/upload", "ticket" to "t", "maxBytes" to 100, "accept" to "", "direct" to false))
        try { port.upload(ref, ticket); fail("uploaded as somebody else") } catch (e: TransportException) { assertEquals(401, e.status) }
        assertEquals(emptyList<Pair<String, String?>>(), seen)
    }

    /** Sign-in is set up in the settings while the UI is open: it still runs as before, with nobody's copy. */
    fun testWithSignInSetUpWhileTheUiIsOpenNobodysCopyTakesWhatAPersonDoes() {
        gate.dispose(); scope = null; open(); scope = SCOPE
        signIn("ana")
        api.initialLoad("", emptyMap())
        val kept = gate.current?.session?.let { it.sync(); it.enqueueAction(linkedMapOf("route" to "/jobs/1", "actionId" to "approve"), "k1", "Approve") } ?: false
        seen.clear()
        signIn("bernat")
        gate.refresh()?.session?.sync()
        assertEquals("sent as", emptyList<String?>(), approvals())
        assertFalse("kept in nobody's copy", kept)
    }

    /** Another window signs Ana out and Bernat in; there is no connection in this one. */
    fun testWithNoConnectionTheOtherWindowKeepsNothingForTheNewPerson() {
        gate.dispose(); open(boundToPerson = true)
        val session = anaLeavesAChange()
        sessions.signOut(key)
        sessions.signedIn(key, io.mateu.ijp.auth.OidcDeviceFlow.Tokens(tokenOf("bernat"), null, null))
        gate.connectivity.unreachable()
        try {
            api.runAction("/jobs/1", "", "approve", null, "ux_main", mapOf("id" to "1"), emptyMap(), emptyMap(), idempotencyKey = "k2")
            fail("not refused")
        } catch (e: io.mateu.ijp.api.PersonChangedException) {
            assertFalse("not a connection failure", Failures.classify(e).kind in listOf("offline", "timeout"))
        }
        assertFalse(gate.canQueue())
        assertFalse(gate.enqueueAction(linkedMapOf("actionId" to "approve"), "k2", "Approve"))
        assertEquals(emptyList<Pair<String, String?>>(), seen)
        val bernat = DesktopOffline.ownerOf(tokenOf("bernat"), SCOPE)!!
        assertFalse("a copy of Bernat's was opened", dir.walk().any { OfflineDatabases.digest(bernat) in it.name || bernat in it.name })
        assertFalse(session.active)
        // Ana is back: hers is all there, and goes out as hers
        gate.connectivity.reachable()
        sessions.signOut(key)
        sessions.signedIn(key, io.mateu.ijp.auth.OidcDeviceFlow.Tokens(tokenOf("ana", 2), null, null))
        gate.refresh()!!.session.sync()
        assertEquals(listOf<String?>("ana"), approvals())
    }

    /** Tokens that say nothing about the person, with no id token either: online only, as on the web. */
    fun testWithTokensThatNameNobodyNothingIsKeptThatTheNextPersonCouldSend() {
        sessions.rememberAccessToken(key, "opaque-ana")
        api.initialLoad("", emptyMap())
        val kept = gate.current?.session?.let { it.sync(); it.enqueueAction(linkedMapOf("route" to "/jobs/1", "actionId" to "approve"), "k1", "Approve") } ?: false
        seen.clear()
        sessions.rememberAccessToken(key, "opaque-bernat")
        gate.refresh()?.session?.sync()
        assertEquals("sent as", emptyList<String?>(), approvals())
        assertFalse(kept)
    }

    private companion object { const val SCOPE = "https://idp|client" }
}
