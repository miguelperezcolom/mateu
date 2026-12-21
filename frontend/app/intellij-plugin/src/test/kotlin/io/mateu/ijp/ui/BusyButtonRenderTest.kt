package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.intellij.testFramework.PlatformTestUtil
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import com.sun.net.httpserver.HttpServer
import io.mateu.ijp.state.AppContext
import io.mateu.ijp.state.AppSession
import java.awt.Container
import java.awt.Dimension
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import javax.swing.JButton
import javax.swing.JComponent

/**
 * The busy button on the desktop (conformance/client/busy-button.json): a pressed Button shows the
 * platform spinner and its busy label while its action runs, keeps its width and accessible name,
 * refuses a second press, and is put back however the run ends — driven against a stub server that
 * holds its answer until the test lets it go.
 */
class BusyButtonRenderTest : BasePlatformTestCase() {

    private val mapper = ObjectMapper()
    private fun json(s: String): JsonNode = mapper.readTree(s)

    private lateinit var server: HttpServer
    private val requests = CopyOnWriteArrayList<JsonNode>()
    @Volatile private var release = CountDownLatch(0)
    @Volatile private var status = 200
    private val notices = CopyOnWriteArrayList<Triple<String?, String, String>>()

    override fun setUp() {
        super.setUp()
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.executor = java.util.concurrent.Executors.newCachedThreadPool()
        server.createContext("/") { ex ->
            requests.add(mapper.readTree(ex.requestBody.readAllBytes()))
            // a test that never releases its answer gets a timeout answer instead of a hung server
            val code = if (release.await(5, TimeUnit.SECONDS)) status else 504
            val bytes = """{"fragments":[],"messages":[],"commands":[]}""".toByteArray()
            ex.responseHeaders.add("Content-Type", "application/json")
            ex.sendResponseHeaders(code, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
        }
        server.start()
        // as in the IDE (and in the full test run): the status-bar progress follows ServerActivity
        io.mateu.ijp.plugin.MateuServerProgress.install()
    }

    override fun tearDown() {
        try {
            release.countDown()
            server.stop(0)
        } finally {
            super.tearDown()
        }
    }

    private fun context(): AppContext {
        val session = AppSession("http://127.0.0.1:${server.address.port}")
        session.notifier = { title, text, variant, _ -> notices.add(Triple(title, text, variant)) }
        val ctx = AppContext(session)
        ctx.contentPane = ctx.newSlot()
        return ctx
    }

    private fun flush() = PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()

    private fun await(what: String, cond: () -> Boolean) {
        val until = System.currentTimeMillis() + 5_000
        while (!cond()) {
            flush()
            if (System.currentTimeMillis() > until) fail("timed out waiting for $what")
            Thread.sleep(10)
        }
        flush()
    }

    /**
     * Waits for a request WITHOUT pumping the event queue: once MateuServerProgress is installed (by
     * another test of the run), a wait over 150 ms opens its Task.Backgroundable, which unit-test mode
     * runs synchronously in the pump — the held answer would then be awaited inside it.
     */
    private fun awaitRequests(n: Int) {
        val until = System.currentTimeMillis() + 5_000
        while (requests.size < n) {
            if (System.currentTimeMillis() > until) fail("timed out waiting for request $n")
            Thread.sleep(10)
        }
    }

    private fun all(c: Container): Sequence<java.awt.Component> = sequenceOf<java.awt.Component>(c) +
        c.components.asSequence().flatMap { if (it is Container) all(it) else sequenceOf(it) }

    private fun load(ctx: AppContext, button: String, actions: String, extra: String = ""): JComponent {
        val pane = ctx.loadServerSideComponent(
            json(
                """{"type":"ServerSide","id":"cmp1","serverSideType":"com.example.Booking","route":"/booking",
                    "initialData":{"email":""},
                    "children":[{"type":"ClientSide","metadata":$button}],
                    "actions":$actions $extra}""",
            ),
        )
        ctx.contentPane!!.add(pane)
        flush()
        return pane
    }

    private fun buttonIn(pane: JComponent, accessibleName: String): JButton =
        all(pane).filterIsInstance<JButton>().first { it.accessibleContext.accessibleName == accessibleName }

    fun testAPressedButtonShowsTheSpinnerAndItsBusyLabelKeepsItsWidthAndRefusesASecondPress() {
        val ctx = context()
        val pane = load(ctx, """{"type":"Button","actionId":"save","label":"Save"}""", """[{"id":"save","busyLabel":"  Saving…  "}]""")
        val button = buttonIn(pane, "Save")
        val before = Dimension(button.preferredSize)
        release = CountDownLatch(1)
        button.doClick()
        awaitRequests(1)
        assertTrue(BusyButtons.isBusy(button))
        assertEquals("Saving…", button.text)
        assertSame(com.intellij.ui.AnimatedIcon.Default.INSTANCE, button.icon)
        assertEquals("width kept", before, button.preferredSize)
        assertEquals("the accessible name stays the action's", "Save", button.accessibleContext.accessibleName)
        // the rest of the view stays usable: nothing disabled, no second submission
        assertTrue(button.isEnabled)
        button.doClick()
        Thread.sleep(100)
        assertEquals("a second press sends nothing", 1, requests.size)
        release.countDown()
        await("the run to end") { !BusyButtons.isBusy(button) }
        assertEquals("Save", button.text)
        assertNull(button.icon)
        assertEquals("Save", button.accessibleContext.accessibleName)
        // pressed again after the run: it goes out again
        release = CountDownLatch(0)
        button.doClick()
        await("the second run") { requests.size == 2 }
        await("the second run to end") { !BusyButtons.isBusy(button) }
    }

    fun testWithoutABusyLabelTheButtonKeepsItsOwnLabelBesideTheSpinner() {
        val ctx = context()
        val pane = load(ctx, """{"type":"Button","actionId":"save","label":"Save"}""", """[{"id":"save"}]""")
        val button = buttonIn(pane, "Save")
        release = CountDownLatch(1)
        button.doClick()
        awaitRequests(1)
        assertTrue(BusyButtons.isBusy(button))
        assertEquals("Save", button.text)
        assertNotNull(button.icon)
        release.countDown()
        await("the run to end") { !BusyButtons.isBusy(button) }
    }

    fun testAnIconOnlyButtonShowsTheSpinnerAlone() {
        val ctx = context()
        val pane = load(ctx, """{"type":"Button","actionId":"add","label":"+"}""", """[{"id":"add","busyLabel":"Adding…"}]""")
        val button = all(pane).filterIsInstance<JButton>().first { it.text == "+" }
        release = CountDownLatch(1)
        button.doClick()
        awaitRequests(1)
        assertTrue(BusyButtons.isBusy(button))
        assertTrue("spinner alone", button.text.isNullOrEmpty())
        release.countDown()
        await("the run to end") { !BusyButtons.isBusy(button) }
        assertEquals("+", button.text)
    }

    fun testAFailedRunPutsTheButtonBack() {
        val ctx = context()
        val pane = load(ctx, """{"type":"Button","actionId":"save","label":"Save"}""", """[{"id":"save","busyLabel":"Saving…"}]""")
        val button = buttonIn(pane, "Save")
        status = 500
        button.doClick()
        await("the failure") { notices.any { it.third == "error" } }
        await("the button put back") { !BusyButtons.isBusy(button) }
        assertEquals("Save", button.text)
    }

    fun testARunRefusedOnTheSpotNeverTurnsBusy() {
        val ctx = context()
        val pane = load(
            ctx, """{"type":"Button","actionId":"save","label":"Save"}""",
            """[{"id":"save","validationRequired":true,"busyLabel":"Saving…"}]""",
            ""","validations":[{"fieldId":"email","condition":"state.email","message":"Email is required"}]""",
        )
        val button = buttonIn(pane, "Save")
        button.doClick()
        flush()
        assertFalse(BusyButtons.isBusy(button))
        assertEquals("Save", button.text)
        assertTrue(requests.isEmpty())
        // and the refusal left no lock behind: valid now, it goes out
        ctx.putState("email", "ada@example.com")
        button.doClick()
        await("the request") { requests.size == 1 }
    }

    fun testAClosedViewDoesNotBreakTheRestore() {
        val ctx = context()
        val pane = load(ctx, """{"type":"Button","actionId":"save","label":"Save"}""", """[{"id":"save","busyLabel":"Saving…"}]""")
        val button = buttonIn(pane, "Save")
        release = CountDownLatch(1)
        button.doClick()
        awaitRequests(1)
        ctx.contentPane!!.removeAll()
        release.countDown()
        await("the button put back") { !BusyButtons.isBusy(button) }
    }
}
