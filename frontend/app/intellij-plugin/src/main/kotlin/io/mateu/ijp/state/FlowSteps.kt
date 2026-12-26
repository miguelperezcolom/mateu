package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import io.mateu.ijp.ui.ChromeLanguage
import java.util.Locale

/**
 * Runs a declared flow that WAITS: steps with `when`, and RunAction steps whose `onSuccess` /
 * `onError` go on once the action has ended. The Kotlin twin of the web's libs/mateu `flowSteps.ts`,
 * which explains the rules; conformance/client/flow-steps.json pins them for every renderer.
 *
 * Everything happens on the EDT. A [Host] applies a step's command at once and answers an action's
 * run later, through a callback.
 */
object FlowSteps {

    const val COMMAND = "Flow"
    /** The only version of the `Flow` data this interpreter runs. */
    const val VERSION = 1
    const val MAX_NESTED_FLOWS = 5
    const val MAX_STEPS = 100
    const val MAX_DECLARED_STEPS = 500
    const val MAX_BRANCH_DEPTH = 20
    const val MAX_CONDITION_LENGTH = 1000

    private val STEP_TYPES = setOf("Navigate", "Emit", "CloseOverlay", "RunAction", "MarkClean", "MarkDirty")
    /** What may still run once the overlay holding the firing component is closed. */
    private val AFTER_CLOSE = setOf("Emit", "Navigate")

    /** Why a flow does not run, or stops: no onError runs. */
    enum class Failure(val code: String) {
        CYCLE("cycle"), DEPTH("depth"), BUDGET("budget"), INVALID("invalid"),
        UNKNOWN_STEP("unknown-step"), UNKNOWN_VERSION("unknown-version"),
    }

    /**
     * How an action a step ran ended. [closed]: its answer closed the overlay holding the firing
     * component (a drawer's Save) — it succeeded, and only Emit and Navigate may follow. An overlay
     * the USER closed while it waited is [ActionOutcome.CANCELLED].
     */
    data class Answer(val outcome: ActionOutcome, val closed: Boolean = false)

    interface Host {
        /** Who owns the flows this host runs (a view, an overlay, the shell): it qualifies their ids. */
        val owner: String
        /** Applies a plain step's command; true when a CloseModal closed the overlay holding the firing component. */
        fun apply(command: JsonNode): Boolean
        /**
         * Runs an action and answers, always and once its answer has been applied, how it ended.
         * [last]: nothing in the flow depends on how it ends. Whatever it starts gets [run] as `within`.
         */
        fun run(actionId: String, parameters: JsonNode?, run: Run, last: Boolean, done: (Answer) -> Unit)
        /** The declared flow an action id names, if any, also one that travels as plain commands ([flowOfCommands]). */
        fun flowOf(actionId: String): JsonNode?
        fun condition(expr: String): Expressions.Condition
        /** Whether the view that fired the flow is still on screen. */
        fun alive(): Boolean
        fun warn(message: String)
        /** The run is stopped: the user is told in one translated sentence, [message] goes to the log. */
        fun fail(failure: Failure, message: String)
    }

    /** One run, shared by the flows it starts: their ids (against self-calls), the step budget, the overlay. */
    class Run internal constructor(
        internal val chain: List<String>,
        internal val counter: Counter,
        internal val overlay: Overlay,
        internal val host: Host,
    )
    internal class Counter { var executed = 0 }
    internal class Overlay { var closed = false }

    /** The run whose command is being applied right now: a flow started meanwhile joins it. */
    var active: Run? = null
        private set

    /** Runs [call] as part of [run] (none: as part of no run). */
    fun <T> joining(run: Run?, call: () -> T): T {
        val outer = active
        active = run
        try {
            return call()
        } finally {
            active = outer
        }
    }

    private val json = ObjectMapper()

    private fun absent(node: JsonNode?) = node == null || node.isMissingNode || node.isNull

    /** The data of the `Flow` command an action's commands consist of, or null when it does not wait. */
    fun waitingFlowOf(commands: JsonNode?): JsonNode? =
        commands?.takeIf { it.isArray && it.size() == 1 }?.get(0)
            ?.takeIf { it.path("type").asText() == COMMAND }?.path("data")

    /**
     * The steps of a flow that travels as plain commands, so that a waiting flow naming it runs it
     * inside its own run. Null when a command has no step (a download, a command for another
     * component): the host then runs the action as before.
     */
    fun flowOfCommands(commands: JsonNode?): JsonNode? {
        if (commands == null || !commands.isArray || commands.isEmpty) return null
        waitingFlowOf(commands)?.let { return it }
        val flow = json.createObjectNode().put("v", VERSION)
        val steps = flow.putArray("steps")
        for (command in commands) {
            if (command.path("targetComponentId").asText("").isNotEmpty()) return null
            val data = command.path("data")
            val event = data.path("eventName").takeIf { it.isTextual }
            val step = steps.addObject()
            when (command.path("type").asText()) {
                "NavigateTo" -> step.put("type", "Navigate").put("route", data.takeIf { it.isTextual }?.asText() ?: return null)
                "DispatchEvent" -> {
                    step.put("type", "Emit").put("event", (event ?: return null).asText())
                    if (!absent(data.path("detail"))) step.set<JsonNode>("payload", data.path("detail"))
                }
                "CloseModal" -> {
                    step.put("type", "CloseOverlay")
                    if (event != null) step.put("event", event.asText())
                }
                "MarkAsClean" -> step.put("type", "MarkClean")
                "MarkAsDirty" -> step.put("type", "MarkDirty")
                "RunAction" -> {
                    val actionId = data.path("actionId").takeIf { it.isTextual } ?: return null
                    if (data.path("targetComponentId").asText("").isNotEmpty()) return null
                    step.put("type", "RunAction").put("actionId", actionId.asText())
                    if (data.path("parameters").isObject) step.set<JsonNode>("parameters", data.path("parameters"))
                }
                else -> return null
            }
        }
        return flow
    }

    /** A plain step's command: the same lowering as the server's `Step.toCommand`. */
    fun commandOf(step: JsonNode): JsonNode {
        fun command(type: String, data: JsonNode?): ObjectNode =
            json.createObjectNode().put("type", type).putNull("targetComponentId").also { it.set<JsonNode>("data", data) }
        fun event(name: JsonNode, detail: JsonNode?): ObjectNode = json.createObjectNode().also {
            it.set<JsonNode>("eventName", name)
            it.set<JsonNode>("detail", detail?.takeUnless { d -> absent(d) })
        }
        return when (step.path("type").asText()) {
            "Navigate" -> command("NavigateTo", step.path("route").takeUnless { absent(it) })
            "Emit" -> command("DispatchEvent", event(step.path("event"), step.path("payload")))
            "CloseOverlay" -> command("CloseModal", step.path("event").takeIf { it.asText("").isNotEmpty() }?.let { event(it, null) })
            "MarkClean" -> command("MarkAsClean", null)
            else -> command("MarkAsDirty", null)
        }
    }

    /** Why a definition can not run, checked before any of its steps does; null when it can. */
    private fun problemOf(steps: JsonNode): Pair<Failure, String>? {
        var declared = 0
        fun check(list: JsonNode, depth: Int): Pair<Failure, String>? {
            if (!list.isArray) return Failure.INVALID to "A flow whose steps are not a list: nothing runs."
            if (depth > MAX_BRANCH_DEPTH) return Failure.INVALID to "A flow nested more than $MAX_BRANCH_DEPTH branches deep: nothing runs."
            for (step in list) {
                if (++declared > MAX_DECLARED_STEPS) return Failure.INVALID to "A flow of more than $MAX_DECLARED_STEPS steps: nothing runs."
                if (!step.isObject) return Failure.INVALID to "A step that is not an object: nothing runs."
                val type = step.path("type")
                if (!type.isTextual || type.asText() !in STEP_TYPES) {
                    return Failure.UNKNOWN_STEP to "A step of an unknown type (${type.asText("")}): nothing runs."
                }
                if (step.path("when").isTextual && step.path("when").asText().length > MAX_CONDITION_LENGTH) {
                    return Failure.INVALID to "A condition longer than $MAX_CONDITION_LENGTH characters: nothing runs."
                }
                val branches = listOf(step.path("onSuccess"), step.path("onError")).filterNot { absent(it) }
                if (type.asText() == "RunAction") {
                    if (!step.path("actionId").isTextual || step.path("actionId").asText().isEmpty()) {
                        return Failure.INVALID to "A RunAction step without an action: nothing runs."
                    }
                    for (branch in branches) check(branch, depth + 1)?.let { return it }
                } else if (branches.isNotEmpty()) {
                    return Failure.INVALID to "A ${type.asText()} step with onSuccess or onError: nothing runs."
                }
            }
            return null
        }
        return check(steps, 0)
    }

    /** How a list of steps ended: LEFT, a Navigate ran; STOPPED, the run was stopped. */
    private enum class Ended { OK, ERROR, CANCELLED, LEFT, STOPPED }

    /** The run of a flow [id] entered from [outer] (or a new one), or null when it may not be: reported here. */
    private fun enter(host: Host, outer: Run?, id: String, flow: JsonNode?): Run? {
        val chain = outer?.chain ?: emptyList()
        val key = if (id.isEmpty()) "" else host.owner + '\u0000' + id
        fun refuse(failure: Failure, message: String): Run? { host.fail(failure, message); return null }
        if (key.isNotEmpty() && key in chain) {
            val shown = (chain + key).filter { it.isNotEmpty() }.joinToString(" → ") { it.substringAfter('\u0000') }
            return refuse(Failure.CYCLE, "These steps call themselves ($shown): stopped.")
        }
        // chain[0] is the flow the run started from; the rest, the flows entered since
        if (outer != null && chain.size - 1 >= MAX_NESTED_FLOWS) {
            return refuse(Failure.DEPTH, "These steps go more than $MAX_NESTED_FLOWS flows deep: stopped.")
        }
        val version = flow?.path("v")
        if (version == null || !version.isNumber || version.asDouble() != VERSION.toDouble()) {
            return refuse(Failure.UNKNOWN_VERSION, "A flow of an unknown version ($version): nothing runs.")
        }
        problemOf(flow.path("steps"))?.let { return refuse(it.first, it.second) }
        // the chain and the budget are the run's; whether the firing overlay closed is the host's
        return Run(chain + key, outer?.counter ?: Counter(), outer?.takeIf { it.host === host }?.overlay ?: Overlay(), host)
    }

    /**
     * Runs [flow] (a `Flow` command's data) on [host]; [done] says, once, how it ended. [id]: the
     * action it belongs to — naming it again inside is a cycle. [within]: the run it is part of; a
     * flow started while a step's command is applied joins that run by itself.
     */
    fun start(flow: JsonNode?, host: Host, id: String, within: Run? = null, done: (ActionOutcome) -> Unit = {}) {
        val run = enter(host, within ?: active, id, flow) ?: return done(ActionOutcome.ERROR)
        val flowRun = Execution(host, run)
        flowRun.steps(flow!!.path("steps"), last = true) { ended ->
            done(
                when (ended) {
                    Ended.OK -> ActionOutcome.OK
                    Ended.LEFT -> if (flowRun.failed) ActionOutcome.ERROR else ActionOutcome.OK
                    Ended.CANCELLED -> ActionOutcome.CANCELLED
                    Ended.ERROR, Ended.STOPPED -> ActionOutcome.ERROR
                },
            )
        }
    }

    private class Execution(private val host: Host, private val run: Run) {
        /** An action failed: a Navigate in its onError still ends the run as an error. */
        var failed = false

        /** [last]: nothing after [steps] waits for how they end. */
        fun steps(steps: JsonNode, last: Boolean, from: Int = 0, done: (Ended) -> Unit) {
            var i = from
            while (i < steps.size()) {
                val step = steps.get(i++)
                val type = step.path("type").asText()
                // the component went with its overlay, by design: only what does not need it may follow
                if (run.overlay.closed) {
                    if (type !in AFTER_CLOSE) {
                        host.warn("A $type step after its overlay was closed: the steps end here.")
                        return done(Ended.LEFT)
                    }
                } else if (!host.alive()) {
                    return done(Ended.CANCELLED)
                }
                if (!allows(step)) continue
                if (++run.counter.executed > MAX_STEPS) {
                    host.fail(Failure.BUDGET, "These steps ran more than $MAX_STEPS steps: stopped.")
                    return done(Ended.STOPPED)
                }
                if (type == "RunAction") {
                    val next = i
                    return action(step, last && next == steps.size()) { ended ->
                        if (ended == Ended.OK) steps(steps, last, next, done) else done(ended)
                    }
                }
                val closed = try {
                    joining(run) { host.apply(commandOf(step)) }
                } catch (e: Exception) {
                    host.warn("A $type step could not be applied (${e.message}): the steps end here.")
                    failed = true
                    return done(Ended.ERROR)
                }
                if (type == "Navigate") return done(Ended.LEFT)
                if (type == "CloseOverlay" && closed) run.overlay.closed = true
            }
            done(Ended.OK)
        }

        /** Whether the condition lets the step run: text is evaluated, a boolean means what it says. */
        private fun allows(step: JsonNode): Boolean {
            val condition = step.path("when")
            if (absent(condition)) return true
            if (condition.isBoolean) return condition.asBoolean()
            if (!condition.isTextual) {
                host.warn("A condition that is not text: the step is skipped.")
                return false
            }
            if (condition.asText().isBlank()) return true
            val decided = runCatching { host.condition(condition.asText()) }.getOrDefault(Expressions.Condition.Unknown)
            if (decided is Expressions.Condition.Decided) return decided.value
            host.warn("The condition \"${condition.asText()}\" could not be decided: the step is skipped.")
            return false
        }

        private fun action(step: JsonNode, last: Boolean, done: (Ended) -> Unit) {
            val actionId = step.path("actionId").asText()
            val inner = host.flowOf(actionId)
            if (inner != null) {
                val entered = enter(host, run, actionId, inner) ?: return done(Ended.STOPPED)
                val flow = Execution(host, entered)
                val ignored = last && absent(step.path("onSuccess")) && absent(step.path("onError"))
                return flow.steps(inner.path("steps"), ignored) { ended ->
                    if (flow.failed) failed = true
                    if (ended == Ended.LEFT || ended == Ended.STOPPED) done(ended) else after(step, ended, last, done)
                }
            }
            var answered = false
            val answer: (Answer) -> Unit = { a ->
                if (!answered) {
                    answered = true
                    if (a.closed && a.outcome == ActionOutcome.OK) run.overlay.closed = true
                    after(step, when (a.outcome) {
                        ActionOutcome.OK -> Ended.OK
                        ActionOutcome.ERROR -> Ended.ERROR
                        ActionOutcome.CANCELLED -> Ended.CANCELLED
                    }, last, done)
                }
            }
            val ignored = last && absent(step.path("onSuccess")) && absent(step.path("onError"))
            try {
                host.run(actionId, step.path("parameters").takeIf { it.isObject }, run, ignored, answer)
            } catch (e: Exception) {
                if (answered) throw e
                answer(Answer(ActionOutcome.ERROR))
            }
        }

        private fun after(step: JsonNode, outcome: Ended, last: Boolean, done: (Ended) -> Unit) {
            if ((!run.overlay.closed && !host.alive()) || outcome == Ended.CANCELLED) return done(Ended.CANCELLED)
            val branch = step.path(if (outcome == Ended.OK) "onSuccess" else "onError")
            if (outcome == Ended.OK) return if (absent(branch)) done(Ended.OK) else steps(branch, last, done = done)
            failed = true
            if (absent(branch)) return done(Ended.ERROR)
            // the flow ends here, whatever its onError does: nothing waits for how its steps end
            steps(branch, last = true) { done(if (it == Ended.OK) Ended.ERROR else it) }
        }
    }

    /** What the user reads when a flow stops, in the chrome's six languages (the web's chromeTexts). */
    data class Texts(
        /** `flowStopped`: the definition has a mistake. */
        val stopped: String,
        /** A menu's flow waits for an action of the server, which the plugin can not follow from there. */
        private val notFromMenu: String,
    ) {
        fun notFromMenu(actionId: String) = notFromMenu.replace("{action}", actionId)
    }

    private val TEXTS = mapOf(
        "en" to Texts("These steps stopped: the way they are defined has a mistake.",
            "These steps stopped before “{action}”: from the menu, the plugin cannot wait for it. Nothing was sent."),
        "es" to Texts("Estos pasos se han detenido: su definición tiene un error.",
            "Estos pasos se han detenido antes de «{action}»: desde el menú, el plugin no puede esperar a que termine. No se ha enviado nada."),
        "fr" to Texts("Ces étapes se sont arrêtées : leur définition contient une erreur.",
            "Ces étapes se sont arrêtées avant « {action} » : depuis le menu, le plugin ne peut pas attendre sa fin. Rien n’a été envoyé."),
        "de" to Texts("Diese Schritte wurden angehalten: Ihre Definition enthält einen Fehler.",
            "Diese Schritte wurden vor „{action}“ angehalten: Aus dem Menü kann das Plugin nicht darauf warten. Es wurde nichts gesendet."),
        "pt" to Texts("Estas etapas pararam: a definição delas tem um erro.",
            "Estas etapas pararam antes de “{action}”: a partir do menu, o plugin não pode esperar que termine. Nada foi enviado."),
        "it" to Texts("Questi passaggi si sono fermati: la loro definizione contiene un errore.",
            "Questi passaggi si sono fermati prima di “{action}”: dal menu il plugin non può attenderne la fine. Non è stato inviato nulla."),
    )

    fun texts(locale: Locale?): Texts = ChromeLanguage.pick(locale, TEXTS)
}
