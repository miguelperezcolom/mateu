package io.mateu.ijp.state

import java.util.concurrent.atomic.AtomicLong

/**
 * What the waiting flows of a view hold on to: the view itself — an overlay refreshed in place gets a
 * new [context], and its flows go on in it — and whether it is still there. EDT only.
 */
internal class FlowSeat(var context: AppContext) {
    /** Qualifies the ids of this view's flows ([FlowSteps.Host.owner]). */
    val owner = "view-" + NEXT.incrementAndGet()
    /** The overlay was closed, or the view's tab was. */
    var closed = false
    /** An answer to this view's own action asked to close its overlay. */
    var closedByAnswer = false
    /** Raised by each navigation: a flow started on the previous screen does not go on in this one. */
    var screen = 0
    /** The flows of this view that have not ended, by action id: a second press starts no second run. */
    val running = HashSet<String>()
    /** The actions a flow waits for: told when the view goes, so no run is left waiting. */
    private val waiting = LinkedHashSet<() -> Unit>()

    /** [cancelled] is told if the view goes; the answer takes the call back. */
    fun awaiting(cancelled: () -> Unit): () -> Unit {
        waiting += cancelled
        return { waiting -= cancelled }
    }

    fun cancelWaiting() {
        val all = waiting.toList()
        waiting.clear()
        all.forEach { it() }
    }

    private companion object {
        val NEXT = AtomicLong()
    }
}
