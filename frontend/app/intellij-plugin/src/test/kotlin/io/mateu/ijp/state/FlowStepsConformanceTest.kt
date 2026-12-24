package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The declared flows that wait (conformance/client/flow-steps.json), the same file the web, Redwood
 * and React Native suites run: what a step's `when:` decides, and what a run does step by step. Each
 * condition runs twice, the context as Jackson nodes (the wire-backed state) and as plain maps (the
 * live form state).
 */
class FlowStepsConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private val corpus: JsonNode by lazy {
        val file = generateSequence(File("").absoluteFile) { it.parentFile }
            .map { File(it, "conformance/client/flow-steps.json") }.first { it.isFile }
        mapper.readTree(file)
    }

    fun testTheConditions() {
        val failures = ArrayList<String>()
        for (c in corpus.path("conditions")) {
            val context = corpus.path("contexts").path(c.path("context").asText())
            @Suppress("UNCHECKED_CAST")
            val shapes = mapOf(
                "nodes" to context.fields().asSequence().associate { it.key to it.value },
                "maps" to mapper.convertValue(context, Map::class.java) as Map<String, Any?>,
            )
            val expected = c.path("expected")
            for ((shape, ctx) in shapes) {
                val decided = Expressions.condition(c.path("expr").asText(), ctx)
                val ok = if (expected.path("\$unknown").asBoolean(false)) decided == Expressions.Condition.Unknown
                    else decided == Expressions.Condition.Decided(expected.asBoolean())
                if (!ok) failures += "${c.path("name").asText()} — ${c.path("expr").asText()} [$shape]: expected $expected, got $decided"
            }
        }
        assertTrue("the corpus is not empty", corpus.path("conditions").size() >= 40)
        assertTrue(failures.joinToString("\n", "${failures.size} conditions failed:\n"), failures.isEmpty())
    }

    fun testTheRuns() {
        val failures = ArrayList<String>()
        for (c in corpus.path("flows")) {
            val script = Script(c)
            val flow = mapper.createObjectNode().also {
                if (!c.path("noVersion").asBoolean(false)) it.set<JsonNode>("v", c.get("version") ?: mapper.valueToTree(1))
                it.set<JsonNode>("steps", c.get("steps"))
            }
            val outcomes = ArrayList<ActionOutcome>()
            FlowSteps.start(flow, script.main, c.path("id").asText("")) { outcomes += it }
            script.settle()
            val expected = c.path("expected")
            val problems = ArrayList<String>()
            if (outcomes.map { it.name.lowercase() } != listOf(expected.path("outcome").asText())) problems += "ended $outcomes"
            if (expected.has("trace") && script.trace != expected.path("trace").map { it.asText() }) problems += "did ${script.trace}"
            expected.path("traceCount").properties().forEach { (token, n) ->
                val count = script.trace.count { it == token }
                if (count != n.asInt()) problems += "$count times '$token'"
            }
            val end = expected.path("traceEnd").map { it.asText() }
            if (script.trace.takeLast(end.size) != end) problems += "finished with ${script.trace.takeLast(end.size)}"
            if (FlowSteps.active != null) problems += "left a run active"
            if (problems.isNotEmpty()) failures += "${c.path("name").asText()}: $problems, expected $expected"
        }
        assertTrue("the corpus is not empty", corpus.path("flows").size() >= 80)
        assertTrue(failures.joinToString("\n", "${failures.size} runs failed:\n"), failures.isEmpty())
    }

    /** The scripted hosts of a case (the web test's scriptedHost): each command and action run is a token of [trace]. */
    private inner class Script(private val c: JsonNode) {
        val trace = ArrayList<String>()
        private val state = HashMap<String, Any?>().apply { c.path("state").properties().forEach { (k, v) -> put(k, v) } }
        private val runs = HashMap<String, Int>()
        /** Answers come later, as from the network. */
        private val later = ArrayDeque<() -> Unit>()
        val main = Scripted("main", c)
        private val hosts = c.path("hosts").properties().associate { (name, spec) -> name to Scripted(name, spec) }

        fun settle() { while (later.isNotEmpty()) later.removeFirst()() }

        inner class Scripted(override val owner: String, private val spec: JsonNode) : FlowSteps.Host {
            private var alive = true

            override fun apply(command: JsonNode): Boolean {
                val token = token(command)
                if (c.path("applyRejects").asText(null) == token) throw IllegalStateException("the command failed")
                trace += token
                if (c.path("leavesAfterCommand").asText(null) == token) alive = false
                val fired = if (command.path("type").asText() == "DispatchEvent")
                    c.path("triggers").path(command.path("data").path("eventName").asText()) else null
                if (fired != null && !fired.isMissingNode) {
                    val host = if (fired.isObject) hosts.getValue(fired.path("host").asText()) else this
                    val id = if (fired.isObject) fired.path("flow").asText() else fired.asText()
                    FlowSteps.start(host.flowOf(id), host, id)
                }
                if (command.path("type").asText() != "CloseModal" || !spec.path("overlay").asBoolean(false)) return false
                if (spec.path("closeKills").asBoolean(false)) alive = false
                return true
            }

            override fun run(actionId: String, parameters: JsonNode?, run: FlowSteps.Run, last: Boolean, done: (FlowSteps.Answer) -> Unit) {
                trace += "run $actionId" + (parameters?.let { " $it" } ?: "")
                val n = runs.merge(actionId, 1, Int::plus)!! - 1
                plain(c.path("plainFlows").path(actionId).toList(), run) {
                    val answer = c.path("actions").path(actionId).path(n)
                    assertFalse("${c.path("name")}: no answer #${n + 1} for $actionId", answer.isMissingNode)
                    later += {
                        answer.path("state").properties().forEach { (k, v) -> state[k] = v }
                        if (c.path("leavesAfter").asText(null) == actionId) alive = false
                        val closes = answer.path("closes").asBoolean(false)
                        if (closes && spec.path("closeKills").asBoolean(false)) alive = false
                        val outcome = if (answer.path("rejects").asBoolean(false)) ActionOutcome.ERROR
                            else ActionOutcome.entries.firstOrNull { it.name.lowercase() == answer.path("outcome").asText() } ?: ActionOutcome.ERROR
                        done(FlowSteps.Answer(outcome, closes))
                    }
                }
            }

            /** Commands the interpreter can not run (a download…): applied as before, inside the run. */
            private fun plain(commands: List<JsonNode>, run: FlowSteps.Run, done: () -> Unit) {
                val command = commands.firstOrNull() ?: return done()
                val next = { plain(commands.drop(1), run, done) }
                if (command.path("type").asText() != "RunAction") { FlowSteps.joining(run) { apply(command) }; return next() }
                val id = command.path("data").path("actionId").asText()
                val inner = flowOf(id)
                if (inner != null) FlowSteps.start(inner, this, id, run) { next() } else run(id, null, run, false) { next() }
            }

            override fun flowOf(actionId: String): JsonNode? =
                spec.path("flows").get(actionId)?.let { steps -> mapper.createObjectNode().put("v", 1).also { it.set<JsonNode>("steps", steps) } }
                    ?: FlowSteps.flowOfCommands(c.path("plainFlows").get(actionId))

            private fun scope(): Map<String, Any?> {
                fun node(name: String): Any = c.get(name) ?: emptyMap<String, Any?>()
                val menu = c.path("menu").asBoolean(false)
                val own = HashMap(state).apply { c.path("parameters").properties().forEach { (k, v) -> put(k, v) } }
                return mapOf("state" to if (menu) emptyMap<String, Any?>() else own, "data" to emptyMap<String, Any?>(),
                    "appState" to node("appState"), "appData" to emptyMap<String, Any?>(), "route" to node("route"))
            }

            private fun token(command: JsonNode): String {
                val data = command.path("data")
                val event = data.path("eventName").asText("")
                return when (command.path("type").asText()) {
                    "NavigateTo" -> "navigate " + Expressions.interpolateUrl(data.asText(), scope())
                    "DispatchEvent" -> "emit $event"
                    "CloseModal" -> "close" + if (event.isEmpty()) "" else " $event"
                    "MarkAsClean" -> "clean"
                    "MarkAsDirty" -> "dirty"
                    else -> "command " + command.path("type").asText()
                }
            }

            override fun condition(expr: String) = Expressions.condition(expr, scope())
            override fun alive() = alive
            override fun warn(message: String) { trace += "warn" }
            override fun fail(failure: FlowSteps.Failure, message: String) { trace += "fail ${failure.code}" }
        }
    }
}
