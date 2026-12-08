package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.intellij.testFramework.PlatformTestUtil
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import com.sun.net.httpserver.HttpServer
import io.mateu.ijp.ui.ComponentRenderer
import java.awt.Container
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList
import javax.swing.AbstractButton
import javax.swing.JLabel
import javax.swing.JTabbedPane

/**
 * Record editing across levels (design A2/A5) through the real context, against a stub server: a
 * bound dialog's Apply / Cancel stay on the client, a Save posts the loaded islands, a lazy tab is
 * built when first shown.
 */
class RecordEditingBehaviourTest : BasePlatformTestCase() {

    private val mapper = ObjectMapper()
    private fun json(s: String): JsonNode = mapper.readTree(s)

    private lateinit var server: HttpServer
    private val requests = CopyOnWriteArrayList<JsonNode>()
    @Volatile private var answer: String = """{"fragments":[],"messages":[],"commands":[]}"""

    override fun setUp() {
        super.setUp()
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { ex ->
            requests.add(mapper.readTree(ex.requestBody.readAllBytes()))
            val bytes = answer.toByteArray()
            ex.responseHeaders.add("Content-Type", "application/json")
            ex.sendResponseHeaders(200, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun tearDown() {
        try { server.stop(0) } finally { super.tearDown() }
    }

    private fun context(): AppContext {
        val session = AppSession("http://127.0.0.1:${server.address.port}")
        session.notifier = { _, _, _, _ -> }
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

    private fun all(c: Container): Sequence<java.awt.Component> = sequenceOf<java.awt.Component>(c) +
        c.components.asSequence().flatMap { if (it is Container) all(it) else sequenceOf(it) }

    private fun button(c: Container, label: String) =
        all(c).filterIsInstance<AbstractButton>().first { it.text == label }

    private val boundDialog = """{"fragments":[{"targetComponentId":"host","action":"Add","component":
        {"type":"ClientSide","id":"d1","metadata":{"type":"Dialog","headerTitle":"Room rates","boundStatePath":"prices-roomRates",
          "content":{"type":"ServerSide","id":"rates","serverSideType":"com.example.RoomRates","route":"/rates",
            "initialData":{"doubleRoom":120,"single":80,"_embeddedMediator":true},
            "children":[{"type":"ClientSide","metadata":{"type":"Text","text":"Rates"}}]},
          "footer":{"type":"ClientSide","metadata":{"type":"HorizontalLayout"},"children":[
            {"type":"ClientSide","metadata":{"type":"Button","label":"Cancel","actionId":"bound-cancel"}},
            {"type":"ClientSide","metadata":{"type":"Button","label":"Apply","actionId":"bound-apply","buttonStyle":"primary"}}]}}},
        "state":{},"data":{}}],"messages":[],"commands":[]}"""

    fun testApplyOnABoundDialogWritesItsStateIntoTheHostWithoutAskingTheServer() {
        val ctx = context()
        ctx.currentComponentState["name"] = "Hotel"
        ctx.applyIncrement(json(boundDialog))
        flush()
        val pane = ctx.contentPane!!
        await("the dialog body") { all(pane).filterIsInstance<AbstractButton>().any { it.text == "Apply" } }
        button(pane, "Apply").doClick()
        flush()
        assertEquals(120, (ctx.currentComponentState["prices-roomRates-doubleRoom"] as JsonNode).asInt())
        assertEquals(80, (ctx.currentComponentState["prices-roomRates-single"] as JsonNode).asInt())
        assertFalse("markers stay out", ctx.currentComponentState.containsKey("prices-roomRates-_embeddedMediator"))
        assertEquals("Hotel", ctx.currentComponentState["name"])
        assertTrue("nothing reaches the server", requests.isEmpty())
    }

    fun testCancelOnABoundDialogChangesNothing() {
        val ctx = context()
        ctx.applyIncrement(json(boundDialog))
        flush()
        val pane = ctx.contentPane!!
        await("the dialog body") { all(pane).filterIsInstance<AbstractButton>().any { it.text == "Cancel" } }
        button(pane, "Cancel").doClick()
        flush()
        assertTrue(ctx.currentComponentState.keys.none { it.startsWith("prices-") })
        assertTrue("nothing reaches the server", requests.isEmpty())
    }

    fun testASavePostsTheLoadedLevelIslandsUnderTheirKeys() {
        val ctx = context()
        // the level island answers its form, seeded from what the client sent
        answer = """{"fragments":[{"targetComponentId":"","component":{"type":"ServerSide","id":"lvl",
            "serverSideType":"com.example.Allotment","route":"/_level/Hotel/allotment",
            "initialData":{"released":7},"children":[{"type":"ClientSide","metadata":{"type":"Text","text":"Allotment"}}]},
            "state":{},"data":{}}],"messages":[],"commands":[]}"""
        val host = json("""{"type":"ServerSide","id":"host","serverSideType":"com.example.Hotel","route":"/hotels/1",
            "initialData":{"name":"Hotel"},
            "actions":[{"id":"save","validationRequired":true},{"id":"other"}],
            "children":[{"type":"ServerSide","id":"host_level_allotment","serverSideType":"com.example.Allotment",
              "route":"/_level/Hotel/allotment?_embeddedMediator=1&_lazy=1&_level=1&_hostSave=allotment",
              "initialData":{"released":7,"_embeddedMediator":true,"_level":true,"_hostSave":"allotment"},
              "children":[{"type":"ClientSide","metadata":{"type":"App","variant":"MEDIATOR",
                "homeRoute":"/_level/Hotel/allotment?_embeddedMediator=1&_lazy=1&_level=1&_hostSave=allotment",
                "homeServerSideType":"com.example.Allotment"}}]}]}""")
        ctx.contentPane!!.add(ctx.loadServerSideComponent(host))
        await("the level loaded") { requests.isNotEmpty() && all(ctx.contentPane!!).filterIsInstance<JLabel>().any { it.text == "Allotment" } }
        val load = requests.first()
        assertEquals("allotment", load.path("componentState").path("_hostSave").asText())
        assertEquals(7, load.path("componentState").path("released").asInt())

        answer = """{"fragments":[],"messages":[],"commands":[]}"""
        ctx.runAction("save", null)
        await("the save") { requests.size == 2 }
        val islands = requests.last().path("componentState").path("_islands")
        assertEquals(7, islands.path("allotment").path("released").asInt())
        assertEquals("Hotel", requests.last().path("componentState").path("name").asText())

        ctx.runAction("other", null)
        await("the plain action") { requests.size == 3 }
        assertFalse("only a validated action posts islands", requests.last().path("componentState").has("_islands"))
    }

    fun testALazyTabIsDrawnTheFirstTimeItIsSelected() {
        val ctx = context()
        val strip = json("""{"type":"ClientSide","id":"t","metadata":{"type":"TabLayout"},"children":[
            {"type":"ClientSide","metadata":{"type":"Tab","label":"General"},"children":[{"type":"ClientSide","metadata":{"type":"Text","text":"general body"}}]},
            {"type":"ClientSide","metadata":{"type":"Tab","label":"Allotment","lazy":true},"children":[{"type":"ClientSide","metadata":{"type":"Text","text":"lazy body"}}]}]}""")
        val empty = mapper.createObjectNode()
        val page = ComponentRenderer(ctx).render(strip, empty, empty)
        val tabs = all(page).filterIsInstance<JTabbedPane>().single()
        fun texts() = all(page).filterIsInstance<JLabel>().map { it.text }.toList()
        assertTrue(texts().any { it.contains("general body") })
        assertFalse("not drawn before it is shown", texts().any { it.contains("lazy body") })
        tabs.selectedIndex = 1
        flush()
        assertTrue(texts().any { it.contains("lazy body") })
        tabs.selectedIndex = 0
        tabs.selectedIndex = 1
        assertEquals("built once", 1, texts().count { it.contains("lazy body") })
    }
}
