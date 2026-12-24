package io.mateu.ijp.plugin

import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.ui.Messages
import com.intellij.openapi.ui.TestDialog
import com.intellij.openapi.ui.TestDialogManager
import com.intellij.testFramework.LightVirtualFile
import com.intellij.testFramework.PlatformTestUtil
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import com.sun.net.httpserver.HttpServer
import io.mateu.ijp.auth.MateuAuthService
import io.mateu.ijp.auth.MateuCredentials
import java.net.InetSocketAddress
import java.util.Base64
import java.util.Collections
import java.util.concurrent.Executors

/** What a person had open closes with their sign-in, and nothing else does: the project's own service, a stub server. */
class SignOutViewsTest : BasePlatformTestCase() {

    private lateinit var server: HttpServer
    /** (token, body) of every request */
    private val seen = Collections.synchronizedList(ArrayList<Pair<String?, String>>())
    private val service get() = project.getService(MateuProjectService::class.java)
    private val editors get() = FileEditorManager.getInstance(project)
    private val notes = LightVirtualFile("notes.txt", "mine")

    private fun token(who: String) = "h." + Base64.getUrlEncoder().withoutPadding().encodeToString("""{"iss":"https://idp","sub":"$who"}""".toByteArray()) + ".s"
    private fun signIn(who: String) = MateuCredentials.sessions.rememberAccessToken(MateuAuthService.getInstance(project).sessionKey(), token(who))

    override fun setUp() {
        super.setUp()
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.executor = Executors.newCachedThreadPool()
        server.createContext("/") { ex ->
            seen += ex.requestHeaders.getFirst("Authorization")?.removePrefix("Bearer ") to ex.requestBody.readBytes().decodeToString()
            val out = """{"fragments":[],"messages":[],"commands":[]}""".toByteArray()
            ex.responseHeaders.add("Content-Type", "application/json")
            ex.sendResponseHeaders(200, out.size.toLong())
            ex.responseBody.use { it.write(out) }
        }
        server.start()
        TestDialogManager.setTestDialog(TestDialog.YES)
        MateuSettings.getInstance(project).state.apply {
            baseUrl = "http://127.0.0.1:${server.address.port}"
            authMode = MateuSettings.AuthMode.OIDC
            oidcIssuer = "https://idp"
            oidcClientId = "client"
        }
    }

    override fun tearDown() {
        try {
            TestDialogManager.setTestDialog(TestDialog.DEFAULT)
            MateuCredentials.sessions.rememberAccessToken(MateuAuthService.getInstance(project).sessionKey(), null)
            tabs().forEach { it.ctx?.setDirtyState(false) }
            editors.openFiles.forEach(editors::closeFile)
            service.session?.dispose()
            MateuSettings.getInstance(project).loadState(MateuSettings.State())
            server.stop(0)
        } finally {
            super.tearDown()
        }
    }

    private fun waitUntil(what: String, condition: () -> Boolean) {
        val until = System.currentTimeMillis() + 5_000
        while (!condition()) {
            PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
            if (System.currentTimeMillis() > until) fail("timed out waiting for $what")
            Thread.sleep(10)
        }
    }

    private fun tabs() = editors.openFiles.filterIsInstance<MateuVirtualFile>()

    private fun anaWorks(): MateuVirtualFile {
        signIn("ana")
        service.reconnect()
        service.session!!.offline!!.refresh()
        editors.openFile(notes, false)
        service.session!!.openAppRoute("Job 1", "/jobs/1")
        waitUntil("her tab") { tabs().isNotEmpty() }
        return tabs().single().also { it.ctx!!.putState("title", "Ana was here"); it.ctx.setDirtyState(true) }
    }

    fun testNothingOfAPersonStaysOpenAfterSigningOut() {
        val tab = anaWorks()
        val hers = service.session
        hers!!.requestSignOut()
        waitUntil("the end of the session") { !MateuAuthService.getInstance(project).isSignedIn() }
        repeat(20) { PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue(); Thread.sleep(10) }
        assertEquals("tabs left", emptyList<String>(), tabs().map { it.presentableTitle })
        assertTrue("the user's own file", editors.isFileOpen(notes))
        assertTrue(tab.ctx!!.isDisposed)
        assertNotSame(hers, service.session)
        signIn("bernat")
        service.reconnect()
        waitUntil("the UI as Bernat") { seen.any { it.first == token("bernat") } }
        assertFalse("her values with that token", seen.any { it.first == token("bernat") && it.second.contains("Ana was here") })
    }

    fun testSigningOutWithSomethingUnsavedAsksFirst() {
        val tab = anaWorks()
        var asked = ""
        TestDialogManager.setTestDialog { message -> asked = message; Messages.NO }
        service.signOut()
        repeat(20) { PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue(); Thread.sleep(10) }
        assertEquals(SyncIndicator.texts().count("leaveUnsaved", 1), asked)
        assertTrue(MateuAuthService.getInstance(project).isSignedIn())
        assertEquals(listOf(tab), tabs())
        // after a time of inactivity nobody is there to answer
        asked = ""
        service.session!!.requestSignOut(ask = false)
        waitUntil("the end of the session") { !MateuAuthService.getInstance(project).isSignedIn() && tabs().isEmpty() }
        assertEquals("", asked)
    }

    fun testAnotherTokenTypedByHandIsAnotherPerson() {
        MateuSettings.getInstance(project).state.authMode = MateuSettings.AuthMode.TOKEN
        val auth = MateuAuthService.getInstance(project)
        fun owner(token: String): String? {
            auth.setManualToken(token)
            service.reconnect()
            return service.session!!.offline!!.refresh()?.session?.owner
        }
        try {
            val ana = owner("opaque-ana")
            assertNotNull(ana)
            assertFalse(ana == owner("opaque-bernat"))
            assertEquals(ana, owner("opaque-ana"))
        } finally {
            auth.setManualToken(null)
        }
    }

    fun testNorWhenSomebodyElseSignsInWithoutASignOut() {
        anaWorks()
        signIn("bernat")
        service.session!!.offline!!.refresh() // the Sync window's timer sees the new person first
        service.reconnect()
        assertEquals("tabs left", emptyList<String>(), tabs().map { it.presentableTitle })
        assertTrue("the user's own file", editors.isFileOpen(notes))
    }

    fun testTheSamePersonSigningInAgainKeepsTheirTabs() {
        val tab = anaWorks()
        signIn("ana")
        service.reconnect()
        assertEquals(listOf(tab), tabs())
    }
}
