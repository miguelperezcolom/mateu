package io.mateu.ijp.offline

import io.mateu.ijp.api.TokenProvider
import io.mateu.ijp.auth.OidcDeviceFlow
import io.mateu.ijp.auth.OidcSessions
import java.io.File
import java.nio.file.Files
import java.util.Base64
import junit.framework.TestCase

/** Access tokens that don't say who signed in: the sign-in's id token does, or nobody is known. */
class OpaqueTokensTest : TestCase() {

    private val scope = "https://idp|client"
    private val key = OidcSessions.SessionKey.of("https://ui", "https://idp", "client")
    private val secrets = HashMap<String, String>()
    private val store = object : OidcSessions.SecretStore {
        override fun get(account: String) = secrets[account]
        override fun set(account: String, secret: String?) { if (secret == null) secrets.remove(account) else secrets[account] = secret }
    }
    private var sessions = OidcSessions(store)
    private var remembered: String? = null
    private val keys = HashMap<String, String>()
    private lateinit var dir: File
    private lateinit var databases: OfflineDatabases

    override fun setUp() {
        dir = Files.createTempDirectory("mateu-opaque").toFile()
        databases = OfflineDatabases(dir, object : OfflineDatabases.KeyStore {
            override fun get(account: String) = keys[account]
            override fun set(account: String, secret: String?) { if (secret == null) keys.remove(account) else keys[account] = secret }
        })
    }

    override fun tearDown() { dir.deleteRecursively() }

    private fun jwt(who: String) = "h." + Base64.getUrlEncoder().withoutPadding().encodeToString("""{"iss":"https://idp","sub":"$who"}""".toByteArray()) + ".s"
    private fun person(who: String) = DesktopOffline.personOfJwt(jwt(who))!!
    private fun tokens(n: String, idToken: String? = null) = OidcDeviceFlow.Tokens("opaque-$n", "refresh-$n", null, idToken)

    private val provider = object : TokenProvider {
        override fun accessToken() = sessions.accessToken(key)
        override fun sessionScope() = scope
        override fun personOf(token: String) = sessions.personOf(key, token)
    }

    private fun owner() = SignedInOwner(provider, scope, { sessions.isSignedIn(key) }, { remembered }, { remembered = it })

    fun testTheIdTokenSaysWhoAnOpaqueTokenIsOf() {
        sessions.signedIn(key, tokens("a1", jwt("ana")))
        assertEquals(person("ana"), owner().held())
        sessions.signOut(key)
        assertNull(owner().held())
        sessions.signedIn(key, tokens("b1", jwt("bernat")))
        assertEquals(person("bernat"), owner().held())
        assertNull("only for the session's own token", sessions.personOf(key, "opaque-a1"))
    }

    fun testThePersonLastsThroughARestartAndARenewalThatDoesNotSayIt() {
        sessions.signedIn(key, tokens("a1", jwt("ana")))
        sessions = OidcSessions(store)
        assertEquals("opaque-a2", sessions.renew(key) { tokens("a2") })
        assertEquals(person("ana"), owner().held())
        sessions.signOut(key)
        assertTrue("nothing of them is left: $secrets", secrets.isEmpty())
    }

    fun testANamelessTokenIsNobodyNotWhoeverWasHereBefore() {
        sessions.signedIn(key, tokens("a1", jwt("ana")))
        assertEquals(person("ana"), owner().held())
        sessions.signedIn(key, tokens("b1"))
        assertNull(owner().held())
        assertNull(owner().find())
        sessions.evict(key, "opaque-b1") // expired, and no connection to renew it
        assertNull(owner().find())
    }

    fun testTheCopyEverybodySharedIsNotOpenedAgainAfterAnUpgrade() {
        sessions.storeRefreshToken(key, "refresh-a1")
        remembered = DesktopOffline.sharedOwner(scope) // what 3.3.2 remembered
        assertNull(owner().find())
        remembered = person("ana")
        assertEquals(person("ana"), owner().find())
    }

    fun testWhatIsOpenStaysOnlyForTheSamePerson() {
        val owner = owner()
        assertTrue(owner.onlyOf(person("ana")))
        sessions.signedIn(key, tokens("a1", jwt("ana")))
        owner.held()
        assertTrue(owner.onlyOf(person("ana")))
        assertFalse(owner.onlyOf(person("bernat")))
        sessions.signedIn(key, tokens("b1"))
        owner.held()
        assertFalse(owner.onlyOf(person("ana")))
        assertFalse(owner.onlyOf(null))
    }

    fun testACopyOpenedWithNoConnectionCountsAsUsed() {
        sessions.storeRefreshToken(key, "refresh-a1")
        remembered = person("ana")
        val owner = owner()
        assertEquals(person("ana"), owner.find()) // no token: the provider can't be reached
        assertTrue(owner.onlyOf(person("ana")))
        assertFalse(owner.onlyOf(person("bernat")))
    }

    private fun leave(owner: String, vararg ids: String) = databases.open("ui1", owner, true)!!.let { s ->
        ids.forEach { id ->
            s.writeLog(ChangeLog.appendChange(s.readLog(), ChangeLog.NewChange("jobs", id, "update", mapOf("id" to id), emptyMap(), 1), ChangeLog.Ids({ id }, { 0L })))
        }
        s.close()
    }

    private fun left(owner: String) = databases.open("ui1", owner, false)!!.let { s -> s.readLog().map { it.changeId }.also { s.close() } }

    fun testOnlyWhatBelongsToNobodyIsCountedAndDiscarded() {
        val old = "https://old|client"
        leave(DesktopOffline.ANONYMOUS, "n1")
        leave(DesktopOffline.sharedOwner(scope), "s1", "s2")
        leave(DesktopOffline.sharedOwner(old), "o1")
        leave(person("ana"), "a1")
        val nobodys = NobodysChanges(databases, "ui1", listOf(scope, old)) { File(dir, "files") }
        assertEquals(4, nobodys.count())
        leave(DesktopOffline.ANONYMOUS, "n2") // not one the user was told about
        nobodys.discard()
        assertEquals(listOf("a1"), left(person("ana")))
        assertEquals(listOf("n2"), left(DesktopOffline.ANONYMOUS))
        assertEquals(1, nobodys.count())
    }

    fun testCountingMakesNoCopy() {
        assertEquals(0, NobodysChanges(databases, "ui1", listOf(scope)) { File(dir, "files") }.count())
        assertEquals(0, dir.walk().count { it.name.endsWith(".db") })
    }

    fun testAUiWithOfflineDataSaysWhyThereIsNoCopy() {
        val app = com.fasterxml.jackson.databind.ObjectMapper().readTree("""{"fragments":[{"component":{"metadata":{"type":"App","offline":true}}}]}""")
        val rq = OfflineSession.Request("", "_empty", "", null, "ux_main", emptyMap(), emptyMap())
        var said = 0
        val gate = OwnerBoundOffline({ null }, { _, _ -> error("no copy") }, Connectivity("http://127.0.0.1:1", probeSeconds = 3600),
            namesNobody = { provider.accessToken()?.let { DesktopOffline.ownerOf(it, scope, provider::personOf) == null } == true }, onNameless = { said++ })
        gate.via(rq) { app }
        assertEquals("nobody is signed in", 0, said)
        sessions.signedIn(key, tokens("b1"))
        gate.via(rq) { app }
        assertEquals(1, said)
        assertTrue(gate.nameless)
        gate.dispose()
    }
}
