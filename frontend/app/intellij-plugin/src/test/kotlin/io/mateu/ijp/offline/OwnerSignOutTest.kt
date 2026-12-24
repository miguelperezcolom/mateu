package io.mateu.ijp.offline

import java.nio.file.Files
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import junit.framework.TestCase

/** Signing out: whoever was signed in is forgotten at once, and their copy doesn't open again in between. */
class OwnerSignOutTest : TestCase() {

    fun testNobodyIsRememberedPastASignOut() {
        val cache = OwnerCache(held = { null }) { "ana" }
        assertEquals("ana", cache.get())
        var signedIn = true
        val other = OwnerCache(held = { null }) { if (signedIn) "ana" else null }
        assertEquals("ana", other.get())
        signedIn = false
        assertEquals("a few seconds, with no sign-out", "ana", other.get())
        other.clear()
        assertNull(other.get())
    }

    fun testAnAnswerFoundDuringTheSignOutIsNotKept() {
        lateinit var cache: OwnerCache
        var first = true
        cache = OwnerCache(held = { null }) { if (first) { first = false; cache.clear(); "ana" } else null }
        assertNull(cache.get())
        assertNull(cache.get())
    }

    fun testTheCopyIsNotOpenedAgainBeforeTheTokensAreGone() {
        val dir = Files.createTempDirectory("mateu-sign-out").toFile()
        var token: String? = "ana"
        val api = io.mateu.ijp.api.MateuApiClient("http://127.0.0.1:1", "sid")
        val databases = OfflineDatabases(dir, object : OfflineDatabases.KeyStore {
            override fun get(account: String): String? = null
            override fun set(account: String, secret: String?) = Unit
        })
        val owner = OwnerCache(held = { null }) { token }
        val gate = OwnerBoundOffline(owner::get, { who, connectivity ->
            DesktopOffline(api, com.fasterxml.jackson.databind.ObjectMapper(), "ui1", who, owner::get, databases, { null }, { _, _ -> }, dir, connectivity)
        }, Connectivity("http://127.0.0.1:1", probeSeconds = 3600), forgetOwner = owner::clear)
        try {
            assertEquals("ana", gate.refresh()!!.session.owner)
            lateinit var panel: CompletableFuture<DesktopOffline?>
            gate.signOut {
                panel = CompletableFuture.supplyAsync { gate.refresh() } // the Sync window's timer
                Thread.sleep(200)
                token = null
            }
            assertNull(panel.get(5, TimeUnit.SECONDS))
            assertNull(gate.current)
        } finally {
            gate.dispose()
            dir.deleteRecursively()
        }
    }
}
