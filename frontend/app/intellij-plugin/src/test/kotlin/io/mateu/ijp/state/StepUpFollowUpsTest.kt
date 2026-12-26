package io.mateu.ijp.state

import com.intellij.testFramework.PlatformTestUtil
import com.sun.net.httpserver.HttpServer
import io.mateu.ijp.api.StepUp
import io.mateu.ijp.ui.RenderTestCase
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList

/**
 * What follows a `@StepUp` action, from the press to the requests that reach the server. The action
 * runs only once the user is confirmed, so its `OnSuccess` must not run before, and whoever waits for
 * the run hears that it did not go through.
 */
class StepUpFollowUpsTest : RenderTestCase() {

    private val held = """{"fragments":[],"messages":[{"variant":"warning","title":"Confirm it's you","text":"x"}],
        "commands":[{"type":"StepUpRequired","data":{"challenge":"C","method":"totp","input":"code","actionId":"pay"}}]}"""

    override fun tearDown() {
        try { StepUp.asker = null } finally { super.tearDown() }
    }

    private fun settle(millis: Long) {
        val until = System.currentTimeMillis() + millis
        while (System.currentTimeMillis() < until) {
            PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
            Thread.sleep(5)
        }
    }

    /** Presses `pay` (held until a proof comes, only 123456 accepted): how the run ended, and what was sent. */
    /** What `import` streams (null: the usual answer), and whether its connection breaks after it. */
    @Volatile private var events: String? = null
    @Volatile private var breaks = false

    /** What the user was told. */
    private val said = CopyOnWriteArrayList<String>()

    private fun press(actionId: String = "pay", asker: () -> String?): Pair<Boolean, List<String>> {
        val sent = CopyOnWriteArrayList<String>()
        val http = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        http.createContext("/") { ex ->
            val rq = mapper.readTree(ex.requestBody.readAllBytes())
            val action = rq.path("actionId").asText()
            sent.add(action)
            val streamed = "/sse/" in ex.requestURI.path
            val body = when {
                action == StepUp.VERIFY_ACTION && rq.path("parameters").path("response").asText() == "123456" ->
                    """{"fragments":[{"data":{"_stepUp":{"proof":"P"}}}]}"""
                action == StepUp.VERIFY_ACTION -> """{"fragments":[{"data":{"_stepUp":{"error":"Wrong"}}}]}"""
                action in setOf("pay", "import", "__restfetch__") && ex.requestHeaders.getFirst(StepUp.HEADER) != "P" -> held
                else -> """{"fragments":[],"messages":[],"commands":[]}"""
            }.let { if (action == "import" && events != null) events!! else if (streamed) "data:${it.replace("\n", "")}\n\n" else it }.toByteArray()
            ex.responseHeaders.add("Content-Type", if (streamed) "text/event-stream" else "application/json")
            // a broken connection: less than what was promised
            ex.sendResponseHeaders(200, body.size.toLong() + if (action == "import" && breaks) 100 else 0)
            ex.responseBody.use { it.write(body) }
        }
        http.start()
        try {
            val session = AppSession("http://127.0.0.1:${http.address.port}")
            said.clear()
            session.notifier = { a, b, c, d -> said.add(listOf(a, b, c, d).joinToString(" ")) }
            val ctx = AppContext(session)
            ctx.silentErrors = false
            ctx.contentPane = ctx.newSlot()
            ctx.loadServerSideComponent(json("""{"type":"ServerSide","id":"c1","route":"/pay","serverSideType":"x.Pay",
                "actions":[{"id":"pay"},{"id":"receipt"},{"id":"import","sse":true},{"id":"free","sse":true},{"id":"charge","restAction":{"source":{"url":"/payments","method":"POST","proxy":true},"successMessage":"Charged"}}],"initialData":{},
                "triggers":[{"type":"OnSuccess","calledActionId":"pay","actionId":"receipt"},
                    {"type":"OnSuccess","calledActionId":"import","actionId":"receipt"},{"type":"OnSuccess","calledActionId":"free","actionId":"receipt"}],
                "children":[{"type":"ClientSide","metadata":{"type":"Text","text":"Pay"}}]}"""))
            settle(50)
            sent.clear()
            StepUp.asker = { _, _ -> asker() }
            val told = ArrayList<Boolean>()
            ctx.runAction(actionId, null) { told.add(it == ActionOutcome.OK) }
            val until = System.currentTimeMillis() + 5_000
            while (told.isEmpty()) {
                if (System.currentTimeMillis() > until) fail("the run never ended: $sent")
                settle(5)
            }
            settle(300) // what follows it, if anything
            return told.single() to sent.toList()
        } finally {
            http.stop(0)
        }
    }

    fun testConfirmedItsOnSuccessFollowsOnce() {
        assertEquals(true to listOf("pay", StepUp.VERIFY_ACTION, "pay", "receipt"), press { "123456" })
    }

    fun testNothingFollowsWhenTheUserSaysNo() {
        assertEquals(false to listOf("pay"), press { null })
        val answers = mutableListOf("000000")
        assertEquals(false to listOf("pay", StepUp.VERIFY_ACTION), press { answers.removeFirstOrNull() })
    }

    fun testItsOnSuccessDoesNotFollowWhenEveryAttemptIsRefused() {
        assertEquals(false to (listOf("pay") + List(StepUp.MAX_ATTEMPTS) { StepUp.VERIFY_ACTION }), press { "000000" })
    }

    fun testARestActionWhoseSourceAsksForItSaysItWorkedOnlyWhenItDid() {
        assertTrue(press("charge") { "123456" }.first)
        assertTrue(said.toString(), said.any { "Charged" in it })
        assertFalse(press("charge") { null }.first)
        assertTrue(said.toString(), said.isEmpty())
        assertFalse(press("charge") { "000000" }.first)
        assertTrue(said.toString(), said.none { "Charged" in it } && said.any { "failed" in it })
    }

    fun testNothingFollowsAStreamedActionTheServerHolds() {
        // a stream asks for nothing: the action never ran
        assertEquals(false to listOf("import"), press("import") { "123456" })
        assertEquals(true to listOf("free", "receipt"), press("free") { "123456" })
    }

    fun testOnlyAStreamThatEndsWellIsASuccess() {
        fun event(messages: String = "", commands: String = "") = """data:{"fragments":[],"messages":[$messages],"commands":[$commands]}""" + "\n\n"
        fun progress(state: String) = event(commands = """{"type":"Progress","data":{"taskId":"t1","title":"Import","state":"$state"}}""")
        val error = event("""{"variant":"error","text":"Row 2"}""")
        fun followed(stream: String, broken: Boolean = false): Pair<Boolean, List<String>> {
            events = stream
            breaks = broken
            return press("import") { null }.let { (went, sent) -> went to sent.filterNot { it.startsWith("_progress") } }
        }
        assertEquals("ends well", true to listOf("import", "receipt"), followed(progress("running") + progress("done")))
        val nothing = false to listOf("import")
        assertEquals("an error", nothing, followed(event() + error + event()))
        assertEquals("a failed task", nothing, followed(progress("running") + progress("failed")))
        assertEquals("cancelled", nothing, followed(progress("running") + progress("cancelled")))
        assertEquals("cut in the middle of an answer", nothing, followed(event() + "data:{\"messa"))
        assertEquals("broken", nothing, followed(event(), broken = true))
    }
}
