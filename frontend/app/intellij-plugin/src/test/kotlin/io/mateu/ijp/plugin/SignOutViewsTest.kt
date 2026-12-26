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
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** What a person had open closes with their sign-in, and nothing else does: the project's own service, a stub server. */
class SignOutViewsTest : BasePlatformTestCase() {

    private lateinit var server: HttpServer
    /** (token, body) of every request */
    private val seen = Collections.synchronizedList(ArrayList<Pair<String?, String>>())
    /** the answer of /jobs/2 waits for it */
    @Volatile private var hold: CountDownLatch? = null
    private val held = CountDownLatch(1)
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
            val asked = ex.requestBody.readBytes().decodeToString()
            val second = "/jobs/2" in asked
            seen += ex.requestHeaders.getFirst("Authorization")?.removePrefix("Bearer ") to asked
            hold?.takeIf { second }?.let { held.countDown(); it.await(5, TimeUnit.SECONDS) }
            val out = """{"fragments":[],"messages":[],"commands":[]}""".replace("\"fragments\":[]", if (second) RECORD else "\"fragments\":[]").toByteArray()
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

    fun testACopyThatCannotBeReadKeepsNobodySignedIn() {
        anaWorks()
        val copy = service.session!!.offline!!.current!!.session
        assertTrue(copy.activate(io.mateu.ijp.offline.OfflineSession.AppTarget("", null), syncNow = false))
        val store = copy.javaClass.getDeclaredField("store").apply { isAccessible = true }.get(copy) as io.mateu.ijp.offline.OfflineStore
        store.close()
        assertTrue("the copy can't be read", runCatching { copy.pendingCount() }.isFailure)
        service.session!!.requestSignOut()
        waitUntil("the end of the session") { !MateuAuthService.getInstance(project).isSignedIn() && tabs().isEmpty() }
    }

    /** Two tabs, and the first one fails while it closes. */
    private fun twoTabsTheFirstFails(): MateuVirtualFile {
        val first = anaWorks()
        service.session!!.openRemoteViewHandler!!("Fed job", "/jobs/1", "", null, null, "/fed")
        waitUntil("the second tab") { tabs().size == 2 }
        settle()
        first.ctx!!.setDirtyState(true)
        first.ctx.onDirtyChanged = { error("cannot close") }
        return first
    }

    fun testATabThatFailsWhileClosingKeepsNothingElseOpen() {
        twoTabsTheFirstFails()
        val hers = service.session
        hers!!.requestSignOut()
        waitUntil("the UI started again") { service.session !== hers }
        assertFalse(MateuAuthService.getInstance(project).isSignedIn())
        assertEquals("tabs left", emptyList<String>(), tabs().map { it.presentableTitle })
    }

    fun testNorDoesItStopStartAgain() {
        val notices = Collections.synchronizedList(ArrayList<com.intellij.notification.Notification>())
        project.messageBus.connect(testRootDisposable).subscribe(com.intellij.notification.Notifications.TOPIC, object : com.intellij.notification.Notifications {
            override fun notify(notification: com.intellij.notification.Notification) { notices += notification }
        })
        val tab = twoTabsTheFirstFails()
        val hers = service.session
        signIn("bernat")
        tab.ctx!!.runAction("save", emptyMap())
        val again = SyncIndicator.texts()["startAgain"]
        fun notice() = notices.toList().firstOrNull { n -> n.actions.any { it.templatePresentation.text == again } }
        waitUntil("the notice") { notice() != null }
        assertSame(hers, service.session)
        com.intellij.notification.Notification.fire(notice()!!, notice()!!.actions.first { it.templatePresentation.text == again }, null)
        waitUntil("the UI started again") { service.session !== hers && service.session != null }
        assertEquals("tabs left", emptyList<String>(), tabs().map { it.presentableTitle })
    }

    fun testATabThatStaysOpenShowsNothing() {
        val tab = anaWorks()
        closeMateuTabs(project) { error("cannot close") }
        assertEquals(listOf(tab), tabs())
        assertEquals(0, tab.ui.componentCount)
        assertEquals("Mateu", tab.presentableTitle)
        assertTrue(tab.ctx!!.isDisposed)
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

    fun testNorWhenSignInIsTurnedOff() {
        anaWorks()
        MateuCredentials.sessions.rememberAccessToken(MateuAuthService.getInstance(project).sessionKey(), null) // expired
        MateuSettings.getInstance(project).state.authMode = MateuSettings.AuthMode.NONE
        service.signInChanged()
        assertEquals("tabs left", emptyList<String>(), tabs().map { it.presentableTitle })
        MateuSettings.getInstance(project).state.authMode = MateuSettings.AuthMode.OIDC
    }

    fun testAnAnswerThatComesAfterThePersonChangedOpensNothing() {
        anaWorks()
        hold = CountDownLatch(1)
        service.session!!.openDetailHandler!!.invoke("Job 2", "/jobs/2", "", null, null)
        waitUntil("her request") { held.count == 0L }
        signIn("bernat")
        service.reconnect()
        hold!!.countDown()
        repeat(60) { PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue(); Thread.sleep(10) }
        assertEquals("tabs left", emptyList<String>(), tabs().map { it.presentableTitle })
    }

    fun testTheOneSignedOutIsTheUiThatWasOpen() {
        anaWorks()
        val auth = MateuAuthService.getInstance(project)
        val hers = auth.sessionKey()
        service.session!!.requestSignOut()
        MateuSettings.getInstance(project).state.oidcClientId = "another" // another UI is opened meanwhile
        MateuCredentials.sessions.rememberAccessToken(auth.sessionKey(), token("ana"))
        waitUntil("the end of her session") { !MateuCredentials.sessions.isSignedIn(hers) }
        assertTrue(auth.isSignedIn())
    }

    /** Ana's copy opened with no connection: no token, only what is remembered of her. */
    private fun anaStartsOffline() {
        anaWorks()
        tabs().forEach { it.ctx!!.setDirtyState(false) }
        editors.openFiles.forEach(editors::closeFile)
        val key = MateuAuthService.getInstance(project).sessionKey()
        MateuCredentials.sessions.storeRefreshToken(key, "refresh-ana")
        MateuCredentials.sessions.rememberAccessToken(key, null)
        service.reconnect()
        assertEquals(io.mateu.ijp.offline.DesktopOffline.personOfJwt(token("ana")), service.session!!.offline!!.refresh()?.session?.owner)
    }

    private fun bernatSignsIn() {
        MateuCredentials.sessions.signedIn(MateuAuthService.getInstance(project).sessionKey(), io.mateu.ijp.auth.OidcDeviceFlow.Tokens(token("bernat"), null, null))
        service.reconnect()
    }

    fun testNorWhenTheFirstPersonStartedWithNoConnection() {
        anaStartsOffline()
        service.session!!.openAppRoute("Job 1", "/jobs/1")
        waitUntil("her tab") { tabs().isNotEmpty() }
        bernatSignsIn()
        assertEquals("tabs left", emptyList<String>(), tabs().map { it.presentableTitle })
    }

    fun testNorATabOfAMountedUiWhichSendsNothingMore() {
        anaStartsOffline()
        service.session!!.openRemoteViewHandler!!("Fed job", "/jobs/1", "", null, null, "/fed")
        waitUntil("her tab") { tabs().isNotEmpty() }
        val tab = tabs().single()
        assertNotSame(service.session, tab.ctx!!.session)
        repeat(50) { PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue(); Thread.sleep(10) } // her screen settles
        tab.ctx.putState("title", "Ana was here")
        bernatSignsIn()
        assertEquals("tabs left", emptyList<String>(), tabs().map { it.presentableTitle })
        assertTrue(tab.ctx.session.isDisposed)
        seen.clear()
        runCatching { tab.ctx.runAction("save", emptyMap()) }
        repeat(100) { PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue(); Thread.sleep(10) }
        assertEquals(emptyList<String>(), seen.toList().map { it.second }.filter { "Ana was here" in it })
    }

    /** This project is Ana's OTHER window: what happens in the first one isn't told to it. */
    private fun savedInTheOtherWindow(mounted: Boolean, elsewhere: (io.mateu.ijp.auth.OidcSessions.SessionKey) -> Unit): List<String?> {
        var tab = anaWorks()
        if (mounted) {
            seen.clear()
            service.session!!.openRemoteViewHandler!!("Fed job", "/jobs/1", "", null, null, "/fed")
            waitUntil("the mounted tab") { tabs().any { it.presentableTitle == "Fed job" } && seen.any { "/jobs/1" in it.second } }
            tab = tabs().first { it.presentableTitle == "Fed job" }
        }
        settle()
        tab.ctx!!.putState("title", "Ana was here")
        elsewhere(MateuAuthService.getInstance(project).sessionKey())
        seen.clear()
        tab.ctx.runAction("save", emptyMap())
        repeat(100) { PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue(); Thread.sleep(10) }
        return seen.toList().filter { "Ana was here" in it.second }.map { it.first }
    }

    private fun settle() = repeat(50) { PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue(); Thread.sleep(10) }

    fun testTheOtherWindowSendsNothingAsWhoeverSignedIn() =
        assertEquals(emptyList<String?>(), savedInTheOtherWindow(false) { MateuCredentials.sessions.signOut(it); signIn("bernat") })

    fun testNorDoesAMountedUiInTheOtherWindow() =
        assertEquals(emptyList<String?>(), savedInTheOtherWindow(true) { MateuCredentials.sessions.signOut(it); signIn("bernat") })

    fun testNorWithNobodySignedInAnyMore() =
        assertEquals(emptyList<String?>(), savedInTheOtherWindow(false) { MateuCredentials.sessions.signOut(it) })

    fun testTheOtherWindowGoesOnWhenTheSamePersonIsBack() =
        assertEquals(listOf<String?>(token("ana")), savedInTheOtherWindow(false) { MateuCredentials.sessions.signOut(it); signIn("ana") })

    fun testSigningOutInTheOtherWindowLeavesTheNewPersonSignedIn() {
        savedInTheOtherWindow(false) { MateuCredentials.sessions.signOut(it); signIn("bernat") }
        val old = service.session
        service.session!!.requestSignOut()
        waitUntil("a fresh start") { service.session !== old }
        assertTrue(MateuAuthService.getInstance(project).isSignedIn())
        assertEquals("tabs left", emptyList<String>(), tabs().map { it.presentableTitle })
    }

    fun testNorWhenAnotherProviderIsSetUp() {
        anaWorks()
        MateuSettings.getInstance(project).state.oidcIssuer = "https://other"
        service.signInChanged()
        assertEquals("tabs left", emptyList<String>(), tabs().map { it.presentableTitle })
        MateuSettings.getInstance(project).state.oidcIssuer = "https://idp"
    }

    private companion object {
        const val RECORD = """"fragments":[{"component":{"type":"ServerSide","id":"e","serverSideType":"app.Job","initialData":{},"children":[]},"state":{}}]"""
    }

    fun testTheSamePersonSigningInAgainKeepsTheirTabs() {
        val tab = anaWorks()
        signIn("ana")
        service.reconnect()
        assertEquals(listOf(tab), tabs())
    }
}
