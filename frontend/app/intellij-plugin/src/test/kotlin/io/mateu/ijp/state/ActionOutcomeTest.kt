package io.mateu.ijp.state

import com.intellij.testFramework.PlatformTestUtil
import com.sun.net.httpserver.HttpServer
import io.mateu.ijp.api.StepUp
import io.mateu.ijp.ui.RenderTestCase
import java.net.InetSocketAddress

/**
 * How a run of an action ends for whoever waits on it: it went through, it failed, or nothing ran
 * (the user said no). A flow's next step depends on telling a cancelled question from a failure.
 */
class ActionOutcomeTest : RenderTestCase() {

    private val held = """{"fragments":[],"messages":[{"variant":"warning","title":"Confirm it's you","text":"…"}],
        "commands":[{"type":"StepUpRequired","data":{"challenge":"C","method":"totp","input":"code","actionId":"save"}}]}"""

    override fun tearDown() {
        try { StepUp.asker = null } finally { super.tearDown() }
    }

    private fun screen(actions: String, extra: String = ""): AppContext {
        val ctx = context()
        ctx.silentErrors = false
        ctx.session.notifier = { _, _, _, _ -> }
        ctx.contentPane = ctx.newSlot()
        ctx.captureComponentContext(json("""{"type":"ServerSide","id":"c1","serverSideType":"x.Order","actions":$actions$extra}"""), "x.Order")
        return ctx
    }

    private fun outcomeOf(ctx: AppContext, actionId: String = "save"): ActionOutcome {
        val told = ArrayList<ActionOutcome>()
        ctx.runAction(actionId, null) { told.add(it) }
        val until = System.currentTimeMillis() + 5_000
        while (told.isEmpty()) {
            PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
            if (System.currentTimeMillis() > until) fail("the run never ended")
            Thread.sleep(5)
        }
        PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
        return told.single()
    }

    fun testAnAnswerIsOkUnlessAnyOfItsMessagesIsAnError() {
        val ctx = screen("""[{"id":"save"}]""")
        server.answer = """{"fragments":[],"commands":[],"messages":[{"variant":"warning","text":"Late"}]}"""
        assertEquals(ActionOutcome.OK, outcomeOf(ctx))
        server.answer = """{"fragments":[],"commands":[],"messages":[{"variant":"success","text":"1 saved"},{"variant":"error","text":"1 refused"}]}"""
        assertEquals(ActionOutcome.ERROR, outcomeOf(ctx))
    }

    fun testARefusalBeforeSendingIsAnError() {
        val ctx = screen(
            """[{"id":"save","validationRequired":true},{"id":"archive","rowsSelectedRequired":true}]""",
            ""","validations":[{"fieldId":"email","condition":"state.email","message":"Email is required"}]""",
        )
        assertEquals(ActionOutcome.ERROR, outcomeOf(ctx, "save"))
        assertEquals(ActionOutcome.ERROR, outcomeOf(ctx, "archive"))
        assertTrue(server.requests.isEmpty())
    }

    fun testAConfirmationNotGivenIsCancelled() {
        // headless: the question is never answered yes
        val ctx = screen("""[{"id":"save","confirmationRequired":true}]""")
        assertEquals(ActionOutcome.CANCELLED, outcomeOf(ctx))
        assertTrue(server.requests.isEmpty())
    }

    fun testAStepUpTheUserCancelsIsCancelledAndOneNeverAcceptedIsAnError() {
        val ctx = screen("""[{"id":"save"}]""")
        server.answer = held // the server holds the action, and accepts no answer
        StepUp.asker = { _, _ -> null }
        assertEquals(ActionOutcome.CANCELLED, outcomeOf(ctx))
        StepUp.asker = { _, _ -> "000000" }
        assertEquals(ActionOutcome.ERROR, outcomeOf(ctx))
        StepUp.asker = null // nobody to ask: held, so it did not run
        assertEquals(ActionOutcome.ERROR, outcomeOf(ctx))
    }

    fun testAnActionTheServerCannotTakeIsAnError() {
        val ctx = screen("""[{"id":"save"}]""")
        ctx.silentErrors = true
        server.close()
        assertEquals(ActionOutcome.ERROR, outcomeOf(ctx))
    }

    fun testAStreamFailsWhenAnyOfItsAnswersCarriesAnError() {
        var answers = listOf<String>()
        val stream = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        stream.createContext("/") { ex ->
            ex.requestBody.readAllBytes()
            ex.responseHeaders.add("Content-Type", "text/event-stream")
            ex.sendResponseHeaders(200, 0)
            ex.responseBody.use { out -> answers.forEach { out.write("data:$it\n\n".toByteArray()) } }
        }
        stream.start()
        try {
            val session = AppSession("http://127.0.0.1:${stream.address.port}")
            session.notifier = { _, _, _, _ -> }
            val ctx = AppContext(session)
            ctx.contentPane = ctx.newSlot()
            ctx.captureComponentContext(json("""{"type":"ServerSide","id":"c1","serverSideType":"x.Order","actions":[{"id":"save","sse":true}]}"""), "x.Order")
            val step = """{"fragments":[],"commands":[],"messages":[]}"""
            answers = listOf(step, step)
            assertEquals(ActionOutcome.OK, outcomeOf(ctx))
            answers = listOf(step, """{"fragments":[],"commands":[],"messages":[{"variant":"error","text":"Row 2"}]}""", step)
            assertEquals(ActionOutcome.ERROR, outcomeOf(ctx))
            answers = listOf(held.replace("\n", "")) // a stream asks for no step-up: the action never ran
            assertEquals(ActionOutcome.ERROR, outcomeOf(ctx))
        } finally {
            stream.stop(0)
        }
    }

    fun testAClosedViewIsCancelled() {
        val ctx = screen("""[{"id":"save"}]""")
        ctx.contentPane = null
        assertEquals(ActionOutcome.CANCELLED, outcomeOf(ctx))
    }

    /** What a 3.3 plugin does with the command a flow that waits is sent as: nothing, not even part of it. */
    fun testACommandThisVersionDoesNotKnowDoesNothing() {
        val ctx = screen("""[{"id":"save"}]""")
        val views = ArrayList<String?>()
        ctx.nativeToolbarHost = true
        ctx.session.openViewHandler = { _, route, _, _, _ -> views.add(route) }
        ctx.applyIncrement(json("""{"fragments":[],"messages":[],"commands":[{"type":"SomethingNewer","data":{"v":1,"steps":[
            {"type":"RunAction","actionId":"save"},{"type":"Navigate","route":"/orders"}]}}]}"""))
        PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
        assertTrue(server.requests.isEmpty())
        assertTrue(views.isEmpty())
    }
}
