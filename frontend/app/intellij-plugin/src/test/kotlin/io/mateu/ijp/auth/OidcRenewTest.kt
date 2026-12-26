package io.mateu.ijp.auth

import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import junit.framework.TestCase

/** A token refresh still on its way when the person signs out, or somebody else signs in. */
class OidcRenewTest : TestCase() {

    private val stored = java.util.concurrent.ConcurrentHashMap<String, String>()
    private val revoked = java.util.concurrent.CopyOnWriteArrayList<String>()
    private val sessions = OidcSessions(object : OidcSessions.SecretStore {
        override fun get(account: String) = stored[account]
        override fun set(account: String, secret: String?) { if (secret == null) stored.remove(account) else stored[account] = secret }
    }, { _, token -> revoked += token })
    private val key = OidcSessions.SessionKey.of("https://ui", "https://idp", "client")

    private fun tokens(who: String, n: Int = 1) = OidcDeviceFlow.Tokens("access-$who-$n", "refresh-$who-$n", null)

    /** Ana's access token is gone and her refresh waits for the provider while [meanwhile] happens. */
    private fun duringAnasRefresh(answer: () -> OidcDeviceFlow.Tokens?, meanwhile: () -> Unit): String? {
        sessions.storeRefreshToken(key, "refresh-ana-1")
        val asked = CompletableFuture<Unit>()
        val answers = CompletableFuture<Unit>()
        val renewed = CompletableFuture.supplyAsync {
            sessions.renew(key) { used ->
                assertEquals("refresh-ana-1", used)
                asked.complete(Unit)
                answers.get(5, TimeUnit.SECONDS)
                answer()
            }
        }
        asked.get(5, TimeUnit.SECONDS)
        meanwhile() // must not wait for the provider
        answers.complete(Unit)
        return renewed.get(5, TimeUnit.SECONDS)
    }

    fun testItIsKeptWhenNothingChanged() {
        assertEquals("access-ana-2", duringAnasRefresh({ tokens("ana", 2) }) {})
        assertEquals("refresh-ana-2", sessions.refreshToken(key))
    }

    fun testASignOutIsNotUndone() {
        assertNull(duringAnasRefresh({ tokens("ana", 2) }) { sessions.signOut(key) })
        assertFalse(sessions.isSignedIn(key))
        assertEquals("the token issued meanwhile is of nobody", listOf("refresh-ana-1", "refresh-ana-2"), revoked)
    }

    fun testSomebodyElsesSignInStays() {
        assertEquals("access-bernat-1", duringAnasRefresh({ tokens("ana", 2) }) { sessions.signOut(key); sessions.signedIn(key, tokens("bernat")) })
        assertEquals("access-bernat-1", sessions.accessToken(key))
        assertEquals("refresh-bernat-1", sessions.refreshToken(key))
    }

    fun testARefusedRefreshDoesNotSignSomebodyElseOut() {
        duringAnasRefresh({ throw OidcDeviceFlow.RefreshTokenRevoked() }) { sessions.signedIn(key, tokens("bernat")) }
        assertEquals("refresh-bernat-1", sessions.refreshToken(key))
    }

    fun testARefusedRefreshTokenIsForgotten() {
        assertNull(duringAnasRefresh({ throw OidcDeviceFlow.RefreshTokenRevoked() }) {})
        assertNull(sessions.refreshToken(key))
    }
}
