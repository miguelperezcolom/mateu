package io.mateu.ijp.state

import com.intellij.testFramework.PlatformTestUtil
import io.mateu.ijp.ui.RenderTestCase
import java.util.concurrent.CountDownLatch
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Flows that wait, in the plugin's own hosts (what [FlowStepsConformanceTest] scripts): a view's
 * actions against the stub server, an overlay that closes, an event that starts another flow, a menu.
 */
class WaitingFlowsTest : RenderTestCase() {

    private val notices = CopyOnWriteArrayList<Pair<String, String>>()
    private val ok = """{"fragments":[],"messages":[],"commands":[]}"""
    private val failed = """{"fragments":[],"messages":[{"variant":"error","text":"No stock"}],"commands":[]}"""

    private fun view(session: AppSession? = null): AppContext {
        val ctx = if (session == null) context() else AppContext(session).also { it.contentPane = it.newSlot() }
        ctx.session.notifier = { _, text, variant, _ -> notices.add(text to variant) }
        ctx.silentErrors = false
        return ctx
    }

    private fun flow(id: String, steps: String) = """{"id":"$id","commands":[{"type":"Flow","targetComponentId":null,"data":{"v":1,"steps":$steps}}]}"""

    private fun declare(ctx: AppContext, vararg actions: String, triggers: String = "[]") =
        ctx.captureComponentContext(json("""{"type":"ServerSide","id":"c1","serverSideType":"x.Orders",
            "actions":[${actions.joinToString(",")}],"triggers":$triggers}"""), "x.Orders")

    private fun waitUntil(what: String, condition: () -> Boolean) {
        val until = System.currentTimeMillis() + 5_000
        while (!condition()) {
            PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
            if (System.currentTimeMillis() > until) fail("timed out waiting for $what (${server.actionIds()}, $notices)")
            Thread.sleep(10)
        }
        PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
    }

    private fun start(ctx: AppContext, id: String, parameters: Map<String, Any?>? = null): List<ActionOutcome> {
        val outcomes = ArrayList<ActionOutcome>()
        ctx.runAction(id, parameters) { outcomes += it }
        return outcomes
    }

    /** An overlay's body, registered as [AppContext] registers the one it opens. */
    private fun drawerOver(page: AppContext): AppContext {
        val drawer = view(page.session)
        page.session.pushOverlay({ drawer }) { drawer.overlayClosed(byUser = false) }
        return drawer
    }

    fun testAFlowWaitsForItsActionAndGoesOnWithWhatItAnswered() {
        val ctx = view()
        ctx.nativeToolbarHost = true
        val opened = ArrayList<String?>()
        ctx.session.openViewHandler = { _, route, _, _, _ -> opened += route }
        server.answers["save"] = """{"fragments":[{"targetComponentId":"","state":{"id":7}}],"messages":[],"commands":[]}"""
        server.hold = CountDownLatch(1)
        declare(ctx, """{"id":"save"}""", flow("go", """[{"type":"RunAction","actionId":"save",
            "onSuccess":[{"type":"Navigate","route":"orders/${'$'}{state.id}","when":"state.id > 5"}]}]"""))
        val outcomes = start(ctx, "go")
        awaitRequests(1)
        assertTrue("it waits", outcomes.isEmpty() && opened.isEmpty())
        assertEquals("a second start while it waits does nothing", listOf(ActionOutcome.CANCELLED), start(ctx, "go"))
        server.hold!!.countDown()
        waitUntil("the navigation") { opened.isNotEmpty() }
        assertEquals(listOf<String?>("orders/7"), opened)
        assertEquals(listOf(ActionOutcome.OK), outcomes)
        assertEquals(listOf("save"), server.actionIds())
        server.hold = null
        start(ctx, "go")
        awaitRequests(2)
    }

    fun testAnActionThatFailsRunsOnErrorAndTheFlowIsAnError() {
        val ctx = view()
        server.answers["save"] = failed
        declare(ctx, """{"id":"save"}""", """{"id":"log"}""", """{"id":"never"}""", flow("go", """[
            {"type":"RunAction","actionId":"save","onSuccess":[{"type":"RunAction","actionId":"never"}],"onError":[{"type":"RunAction","actionId":"log"}]},
            {"type":"RunAction","actionId":"never"}]"""))
        val outcomes = start(ctx, "go")
        waitUntil("the end") { outcomes.isNotEmpty() }
        assertEquals(listOf(ActionOutcome.ERROR), outcomes)
        assertEquals(listOf("save", "log"), server.actionIds())
    }

    fun testABrokenFlowRunsNothingAndSaysSo() {
        val ctx = view()
        declare(ctx, """{"id":"save"}""", flow("go", """[{"type":"RunAction","actionId":"save"},{"type":"Teleport"}]"""))
        assertEquals(listOf(ActionOutcome.ERROR), start(ctx, "go"))
        assertEquals(FlowSteps.texts(io.mateu.ijp.ui.MoneyValues.uiLocale()).stopped to "error", notices.single())
        assertTrue(server.requests.isEmpty())
    }

    fun testAViewThatGoesWhileTheFlowWaitsCancelsItAtOnce() {
        for (leave in listOf<(AppContext) -> Unit>({ it.dispose() }, { it.navigate("/other", "", null, "") })) {
            val ctx = view()
            val gate = CountDownLatch(1)
            server.requests.clear()
            server.hold = gate
            declare(ctx, """{"id":"save"}""", """{"id":"never"}""",
                flow("go", """[{"type":"RunAction","actionId":"save","onSuccess":[{"type":"RunAction","actionId":"never"}]}]"""))
            val outcomes = start(ctx, "go")
            awaitRequests(1)
            leave(ctx)
            assertEquals(listOf(ActionOutcome.CANCELLED), outcomes)
            server.hold = null
            gate.countDown()
            Thread.sleep(200)
            PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
            assertFalse("never" in server.actionIds())
            assertEquals(listOf(ActionOutcome.CANCELLED), outcomes)
        }
    }

    fun testADrawerClosedByItsOwnSaveGoesOnAndThePageItOpenedFromNavigates() {
        val page = view()
        page.nativeToolbarHost = true
        val opened = ArrayList<String?>()
        page.session.openViewHandler = { _, route, _, _, _ -> opened += route }
        val drawer = drawerOver(page)
        drawer.nativeToolbarHost = true
        declare(page, """{"id":"refresh"}""", flow("save", """[{"type":"RunAction","actionId":"refresh"},{"type":"MarkDirty"}]"""),
            triggers = "[]")
        subscribe(page, "saved", "save")
        server.answers["store"] = """{"fragments":[],"messages":[],"commands":[{"type":"CloseModal","data":null}]}"""
        declare(drawer, """{"id":"store"}""", flow("save", """[{"type":"RunAction","actionId":"store","onSuccess":[
            {"type":"Emit","event":"saved"},{"type":"Navigate","route":"lines"}]}]"""))
        val outcomes = start(drawer, "save")
        waitUntil("the page's flow") { "refresh" in server.actionIds() && page.dirty }
        assertEquals(listOf(ActionOutcome.OK), outcomes)
        waitUntil("the navigation") { opened.isNotEmpty() }
        assertEquals(listOf("store", "refresh"), server.actionIds())
        assertNull(page.session.topOverlay())
        assertTrue("no flow was stopped: $notices", notices.isEmpty())
    }

    fun testADrawerTheUserClosesCancelsItsFlow() {
        val page = view()
        val drawer = drawerOver(page)
        server.hold = CountDownLatch(1)
        declare(drawer, """{"id":"store"}""", flow("save", """[{"type":"RunAction","actionId":"store","onSuccess":[{"type":"Emit","event":"saved"}]}]"""))
        var saved = 0
        page.session.subscribe(this, "saved") { saved++ }
        val outcomes = start(drawer, "save")
        awaitRequests(1)
        drawer.overlayClosed(byUser = true)
        assertEquals(listOf(ActionOutcome.CANCELLED), outcomes)
        server.hold!!.countDown()
        Thread.sleep(200)
        PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
        assertEquals(0, saved)
    }

    fun testADrawerRefreshedInPlaceKeepsItsFlowGoing() {
        val page = view()
        val drawer = view(page.session)
        val refreshed = view(page.session)
        server.hold = CountDownLatch(1)
        declare(drawer, """{"id":"store"}""", flow("next", """[{"type":"RunAction","actionId":"store","onSuccess":[{"type":"RunAction","actionId":"load","when":"state.id === 8"}]}]"""))
        declare(refreshed, """{"id":"load"}""")
        val outcomes = start(drawer, "next")
        awaitRequests(1)
        refreshed.takeOver(drawer)
        refreshed.currentComponentState["id"] = 8
        server.hold!!.countDown()
        waitUntil("the end") { outcomes.isNotEmpty() }
        assertEquals(listOf(ActionOutcome.OK), outcomes)
        assertEquals(listOf("store", "load"), server.actionIds())
    }

    fun testAFlowThatFiresItselfThroughAnEventStops() {
        val ctx = view()
        declare(ctx, """{"id":"count"}""", flow("ping", """[{"type":"RunAction","actionId":"count"},{"type":"Emit","event":"again"}]"""))
        subscribe(ctx, "again", "ping")
        val outcomes = start(ctx, "ping")
        waitUntil("the stop") { notices.isNotEmpty() }
        assertEquals(listOf(ActionOutcome.OK), outcomes)
        assertEquals("the event ran it as part of the same run", listOf("count"), server.actionIds())
    }

    fun testAnEventAnActionsAnswerSendsStaysInTheRun() {
        val ctx = view()
        server.answers["count"] = """{"fragments":[],"messages":[],"commands":[{"type":"DispatchEvent","data":{"eventName":"again"}}]}"""
        declare(ctx, """{"id":"count"}""", flow("ping", """[{"type":"RunAction","actionId":"count","onSuccess":[{"type":"MarkClean"}]}]"""))
        subscribe(ctx, "again", "ping")
        start(ctx, "ping")
        waitUntil("the stop") { notices.isNotEmpty() }
        assertEquals(listOf("count"), server.actionIds())
    }

    fun testAFlowInACommandOfAnAnswerRuns() {
        val ctx = view()
        declare(ctx, """{"id":"load"}""")
        ctx.applyIncrement(json("""{"commands":[{"type":"Flow","data":{"v":1,"steps":[{"type":"RunAction","actionId":"load","when":"true"}]}}]}"""))
        awaitRequests(1)
        assertEquals(listOf("load"), server.actionIds())
    }

    // ── the menu ──

    private val leaf = json("""{"label":"Close day","rules":[{"action":"RunAction","actionId":"go"}]}""")

    fun testAMenusFlowReadsTheAppsState() {
        val session = view().session
        val opened = ArrayList<String?>()
        session.openViewHandler = { _, route, _, _, actionId -> opened += actionId ?: route }
        session.appState["day"] = 3
        session.appActions = json("""[${flow("go", """[{"type":"RunAction","actionId":"closeDay","when":"appState.day == 4"},
            {"type":"RunAction","actionId":"openDay","when":"appState.day == 3"}]""")}]""")
        session.openMenuEntry(leaf)
        assertEquals("the last action opens its view: nothing waits for it", listOf<String?>("openDay"), opened)
        assertTrue(notices.isEmpty())
    }

    fun testAMenusFlowThatWouldWaitForAServerActionStopsAndSaysSo() {
        val session = view().session
        val opened = ArrayList<String?>()
        session.openViewHandler = { _, route, _, _, actionId -> opened += actionId ?: route }
        val events = ArrayList<String>()
        for (e in listOf("done", "failed", "after")) session.subscribe(this, e) { events += e }
        session.appActions = json("""[${flow("go", """[{"type":"RunAction","actionId":"closeDay","onSuccess":[{"type":"Emit","event":"done"}],
            "onError":[{"type":"Emit","event":"failed"}]},{"type":"Emit","event":"after"}]""")}]""")
        session.openMenuEntry(leaf)
        assertTrue("$opened $events", opened.isEmpty() && events.isEmpty())
        assertEquals(FlowSteps.texts(io.mateu.ijp.ui.MoneyValues.uiLocale()).notFromMenu("closeDay") to "error", notices.single())
    }

    fun testAMenusFlowWaitsForARestAction() {
        val ctx = view()
        server.json["/day"] = "{}"
        declare(ctx)
        val events = ArrayList<String>()
        for (e in listOf("done", "failed")) ctx.session.subscribe(this, e) { events += e }
        fun app(url: String) = json("""[{"id":"closeDay","restAction":{"source":{"url":"$url"}}},
            ${flow("go", """[{"type":"RunAction","actionId":"closeDay","onSuccess":[{"type":"Emit","event":"done"}],"onError":[{"type":"Emit","event":"failed"}]}]""")}]""")
        ctx.session.appActions = app("${server.baseUrl}/day")
        ctx.session.openMenuEntry(leaf)
        waitUntil("the answer") { events.isNotEmpty() }
        ctx.session.appActions = app("http://127.0.0.1:9/nothing")
        ctx.session.openMenuEntry(leaf)
        waitUntil("the failure") { events.size == 2 }
        assertEquals(listOf("done", "failed"), events)
    }

    /** As an OnCustomEvent trigger of the loaded component does. */
    private fun subscribe(ctx: AppContext, event: String, actionId: String) =
        ctx.registerCustomEventTriggers(json("""[{"type":"OnCustomEvent","eventName":"$event","actionId":"$actionId"}]"""))

}
