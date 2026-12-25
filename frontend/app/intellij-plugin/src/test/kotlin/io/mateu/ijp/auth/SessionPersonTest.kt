package io.mateu.ijp.auth

import io.mateu.ijp.api.PersonChangedException
import java.util.Base64
import junit.framework.TestCase

/** An open UI is of the first person it is used by, whoever signs in from another window ([SessionBoundTokens]). */
class SessionPersonTest : TestCase() {
    private val stored = HashMap<String, String>()
    private val sessions = OidcSessions(object : OidcSessions.SecretStore {
        override fun get(account: String) = stored[account]
        override fun set(account: String, secret: String?) { if (secret == null) stored.remove(account) else stored[account] = secret }
    })
    private val key = OidcSessions.SessionKey.of("https://ui", "https://idp", "client")
    /** what the provider answers to a renewal; null = it can't be reached */
    private var renewal: OidcDeviceFlow.Tokens? = null
    private var told = 0

    private fun open() = SessionBoundTokens("https://ui", { "https://ui" }, "https://idp|client",
        { sessions.renew(key) { renewal } }, { _, rejected -> sessions.evict(key, rejected); sessions.renew(key) { renewal } != null },
        { sessions.accessToken(key) }, { _, token -> sessions.personOf(key, token) }, { sessions.signInOf(key) }, { "changed" }, { told++ })

    private fun jwt(who: String, n: Int = 1) = "h." + Base64.getUrlEncoder().withoutPadding().encodeToString("""{"iss":"i","sub":"$who","n":$n}""".toByteArray()) + ".s"
    private fun signIn(token: String) = sessions.signedIn(key, OidcDeviceFlow.Tokens(token, "refresh-$token", null))
    private fun refused(ask: () -> Unit) = try { ask(); false } catch (e: PersonChangedException) { true }

    fun testSomebodyElsesTokenIsNeverGiven() {
        signIn(jwt("ana"))
        val ui = open()
        assertEquals(jwt("ana"), ui.accessToken())
        sessions.signOut(key)
        signIn(jwt("bernat"))
        assertTrue(refused { ui.accessToken() })
        assertTrue(refused { ui.heldToken() })
        assertTrue(refused { ui.requireSamePerson() })
        assertTrue(refused { ui.onUnauthorized(jwt("ana")) })
        assertEquals("told once", 1, told)
        assertFalse("nor is Bernat signed out from here", ui.isTheirs(sessions.signInOf(key), sessions.accessToken(key)))
    }

    fun testSignedOutNothingGoesWithoutATokenEither() {
        signIn(jwt("ana"))
        val ui = open()
        ui.accessToken()
        sessions.signOut(key)
        assertTrue(refused { ui.accessToken() })
    }

    fun testTheSamePersonSigningInAgainGoesOn() {
        signIn(jwt("ana"))
        val ui = open()
        ui.accessToken()
        sessions.signOut(key)
        assertTrue(refused { ui.accessToken() })
        signIn(jwt("ana", 2))
        assertEquals(jwt("ana", 2), ui.accessToken())
        sessions.signOut(key)
        assertTrue(refused { ui.accessToken() })
        assertEquals("told again: it changed again", 2, told)
    }

    fun testARenewalIsTheSamePerson() {
        for (name in listOf<(Int) -> String>({ jwt("ana", it) }, { "opaque-$it" })) {
            signIn(name(1))
            val ui = open()
            ui.accessToken()
            sessions.rememberAccessToken(key, null)
            renewal = OidcDeviceFlow.Tokens(name(2), null, null)
            assertEquals(name(2), ui.accessToken())
        }
    }

    fun testTheFirstSignInOfAUiOpenedWithNobody() {
        val ui = open()
        assertNull(ui.accessToken())
        signIn(jwt("ana"))
        assertEquals(jwt("ana"), ui.accessToken())
        sessions.signOut(key)
        signIn(jwt("bernat"))
        assertTrue(refused { ui.accessToken() })
    }

    fun testWithNoConnectionAndNoTokenThePersonIsStillTheSame() {
        signIn(jwt("ana"))
        val ui = open()
        ui.accessToken()
        sessions.rememberAccessToken(key, null) // expired, and it can't be renewed now
        assertNull(ui.accessToken())
        ui.requireSamePerson()
        assertEquals(0, told)
    }

    /** Started with no connection as whoever was signed in, before any token was seen. */
    fun testAUiStartedOfflineIsNotTakenByTheNextPerson() {
        stored[key.refreshAccount] = "refresh-ana"
        val ui = open()
        assertNull(ui.accessToken())
        sessions.signOut(key)
        signIn(jwt("bernat"))
        assertTrue(refused { ui.accessToken() })
    }

    /** Tokens that name nobody: another sign-in may be another person. */
    fun testAnotherSignInThatNamesNobodyIsAnotherPerson() {
        signIn("opaque-1")
        val ui = open()
        assertEquals("opaque-1", ui.accessToken())
        signIn("opaque-2")
        assertTrue(refused { ui.accessToken() })
    }

    fun testATypedTokenIsAPersonAndItsRemovalASignOut() {
        var typed: String? = "a"
        val ui = SessionBoundTokens("b", { "b" }, "manual-token", { typed }, { _, _ -> false }, personFor = { _, t -> "p-$t" }, signInFor = { SessionBoundTokens.TYPED })
        assertEquals("a", ui.accessToken())
        typed = null
        assertTrue(refused { ui.accessToken() })
        typed = "b"
        assertTrue(refused { ui.accessToken() })
        typed = "a"
        assertEquals("a", ui.accessToken())
    }
}
