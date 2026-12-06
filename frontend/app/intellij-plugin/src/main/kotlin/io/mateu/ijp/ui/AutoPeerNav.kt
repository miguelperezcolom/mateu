package io.mateu.ijp.ui

import com.intellij.util.ui.JBUI
import io.mateu.ijp.state.AppContext
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JPanel
import javax.swing.SwingUtilities

/**
 * The automatic previous / next record (navigation in depth §6, decision 4): a record page that
 * declares no peer navigation and was reached from a remembered collection ([CollectionMemory])
 * gets the page header's previous / next buttons from it. A step to a record replaces this one in
 * its view; a step across the page edge first asks the collection's own search for the adjacent
 * page ([CollectionMemory.PageFetcher]) and lands on its first (next) / last (previous) row
 * ([Sideways.landingOf]). Declared peer navigation always wins; a cold deep link shows nothing.
 */
object AutoPeerNav {

    /** Whether a page header gets the automatic arrows: no declared peerNav, a routed view's own
     *  top-level header (not an island's, not a nested page's). */
    fun applies(declaresPeerNav: Boolean, level: Int, enclosingPages: Int, island: Boolean, embedded: Boolean): Boolean =
        !declaresPeerNav && level == 0 && enclosingPages <= 1 && !island && !embedded

    /** The button's text: the peer's label when it has one, else Previous / Next. */
    fun textOf(step: Sideways.Step, previous: Boolean): String {
        val label = (step as? Sideways.Step.Route)?.label?.takeIf { it.isNotBlank() }
        return when {
            previous -> "‹ " + (label ?: "Previous")
            else -> (label ?: "Next") + " ›"
        }
    }

    /** What a screen reader says for the button. */
    fun accessibleNameOf(step: Sideways.Step, previous: Boolean): String {
        val label = (step as? Sideways.Step.Route)?.label?.takeIf { it.isNotBlank() }
        val side = if (previous) "Previous record" else "Next record"
        return if (label != null) "$side: $label" else side
    }

    /** The arrows for the record on screen in [ctx], or null when it was not reached from a collection. */
    fun row(ctx: AppContext): JComponent? {
        val memory = ctx.session.collections
        val current = ctx.currentRoute
        val (entry, sideways) = memory.forRecord(current) ?: return null
        if (sideways.isEmpty) return null
        val row = JPanel(FlushFlowLayout(JBUI.scale(8)))
        row.isOpaque = false
        for ((step, previous) in listOf(sideways.prev to true, sideways.next to false)) {
            if (step == null) continue
            val button = JButton(plain(textOf(step, previous)))
            button.accessibleContext.accessibleName = accessibleNameOf(step, previous)
            button.toolTipText = plainTip(accessibleNameOf(step, previous))
            button.addActionListener {
                when (step) {
                    is Sideways.Step.Route -> {
                        memory.stepped(entry, step.route)
                        ctx.navigateSideways(step.route)
                    }
                    is Sideways.Step.Page -> {
                        val fetcher = entry.fetcher ?: return@addActionListener
                        val from = entry.page
                        button.isEnabled = false
                        ctx.session.executor.submit {
                            val fetched = runCatching { fetcher.fetch(step.page, null) }.getOrNull()
                            val landing = Sideways.landingOf(from, current, step, fetched)
                            SwingUtilities.invokeLater {
                                if (landing != null) {
                                    memory.stepped(entry, landing.route, landing.page)
                                    ctx.navigateSideways(landing.route)
                                } else {
                                    button.isEnabled = true
                                    announce(button, if (previous) "No previous record" else "No next record")
                                }
                            }
                        }
                    }
                }
            }
            row.add(button)
        }
        return row
    }
}
