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

    fun testTheSessionEndsEvenIfTheCopyCannotBeWiped() {
        val dir = Files.createTempDirectory("mateu-sign-out").toFile()
        val api = io.mateu.ijp.api.MateuApiClient("http://127.0.0.1:1", "sid")
        lateinit var store: OfflineStore
        var told = 0
        val databases = OfflineDatabases(dir, object : OfflineDatabases.KeyStore {
            val keys = HashMap<String, String>()
            override fun get(account: String) = keys[account]
            override fun set(account: String, secret: String?) { if (secret == null) keys.remove(account) else keys[account] = secret }
        })
        databases.open("ui1", "ana", true)!!.let { store = it
            it.setMeta("offline.app", mapOf("route" to "", "serverSideType" to "app.App"))
            it.setMeta("offline.manifest", mapOf("datasets" to listOf(mapOf("name" to "jobs", "direction" to "both", "key" to "id", "wipeOnSignOut" to true)), "routes" to emptyList<Any>()))
        }
        store.close()
        val gate = OwnerBoundOffline({ "ana" }, { who, connectivity ->
            DesktopOffline(api, com.fasterxml.jackson.databind.ObjectMapper(), "ui1", who, { "ana" }, databases, { null }, { _, _ -> }, dir, connectivity)
        }, Connectivity("http://127.0.0.1:1", probeSeconds = 3600), onNotWiped = { told++ })
        try {
            val session = gate.refresh()!!.session
            assertTrue(session.active)
            // its database breaks underneath
            OfflineSession::class.java.getDeclaredField("store").apply { isAccessible = true }.let { (it.get(session) as OfflineStore).close() }
            var ended = false
            gate.signOut { ended = true }
            assertTrue(ended)
            assertNull(gate.current)
            assertEquals("the user is told", 1, told)
            assertNull("closed", OfflineSession::class.java.getDeclaredField("store").apply { isAccessible = true }.get(session))
            assertFalse(session.active)
        } finally {
            gate.dispose()
            dir.deleteRecursively()
        }
    }

    fun testAMountedUiEndsWithTheOneItIsMountedIn() {
        val host = io.mateu.ijp.state.AppSession("http://127.0.0.1:1")
        val mounted = io.mateu.ijp.ui.remoteSession(host, "http://127.0.0.1:2")
        assertNotSame(host, mounted)
        assertFalse(mounted.isDisposed)
        host.dispose()
        assertTrue(mounted.isDisposed)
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
