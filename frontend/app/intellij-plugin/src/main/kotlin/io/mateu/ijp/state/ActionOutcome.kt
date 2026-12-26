package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.api.StepUp

/**
 * How a run of an action ended, for whoever waits on it (a flow's next step, a kanban move, an agent).
 * The other renderers tell the same three apart.
 */
enum class ActionOutcome {
    /** It ran and nothing in its answer says it failed. */
    OK,
    /** It failed, or it was refused before it was sent (validation, no rows selected). */
    ERROR,
    /** Nothing ran and nobody has to hear about it: the user said no, or the view is gone. */
    CANCELLED;

    companion object {
        /**
         * The outcome an answer tells: any error message means it failed (the server's error boundary
         * answers an exception that way, not with an HTTP error), and so does an answer still HELD for
         * a step-up nobody asked about: the action did not run.
         */
        fun of(answer: JsonNode?): ActionOutcome = when {
            StepUp.wasCancelled(answer) -> CANCELLED
            StepUp.failed(answer) || StepUp.challengeOf(answer) != null -> ERROR
            answer?.path("messages")?.any { it.path("variant").asText("") == "error" } == true -> ERROR
            else -> OK
        }
    }
}
