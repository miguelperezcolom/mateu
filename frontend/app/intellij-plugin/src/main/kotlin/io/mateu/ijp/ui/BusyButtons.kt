package io.mateu.ijp.ui

import io.mateu.ijp.state.BusyPresentation
import java.awt.Dimension
import javax.swing.AbstractButton
import javax.swing.Icon
import javax.swing.SwingUtilities

/**
 * The busy look of a pressed button on Swing (conformance/client/busy-button.json, decided by
 * [io.mateu.ijp.state.busyPresentation]): IntelliJ's own spinner ([com.intellij.ui.AnimatedIcon.Default])
 * inside the button beside the busy text (an icon-only button shows the spinner alone), its width
 * kept (preferred/minimum size locked to the pre-busy size), its accessible name unchanged, and a
 * second press refused while it is busy. Nothing else is blocked: no veil, no modal.
 *
 * [start] / [stop] are EDT-only and tolerate a button whose view was closed meanwhile (plain property
 * sets on a detached component). [stop] restores exactly what [start] changed.
 */
object BusyButtons {
    /** Client property holding the [Saved] look while the button is busy. */
    const val BUSY = "mateu.busy"

    private class Saved(
        var text: String?,
        val icon: Icon?,
        val disabledIcon: Icon?,
        val horizontalTextPosition: Int,
        val preferred: Dimension?,
        val minimum: Dimension?,
        var accessibleName: String?,
    )

    fun isBusy(button: AbstractButton): Boolean = button.getClientProperty(BUSY) != null

    /** The platform's busy icon (animated; the same one the IDE shows for its own progress). */
    private fun spinner(): Icon = com.intellij.ui.AnimatedIcon.Default.INSTANCE

    /** Marks [button] busy with [p]; false (nothing changed) when it is already busy or [p] is not busy. */
    fun start(button: AbstractButton, p: BusyPresentation): Boolean {
        if (!p.busy || isBusy(button)) return false
        val explicitPreferred = if (button.isPreferredSizeSet) button.preferredSize else null
        val explicitMinimum = if (button.isMinimumSizeSet) button.minimumSize else null
        val size = button.preferredSize
        val name = button.accessibleContext.accessibleName
        button.putClientProperty(
            BUSY,
            Saved(button.text, button.icon, button.disabledIcon, button.horizontalTextPosition, explicitPreferred, explicitMinimum, name),
        )
        // width kept: the busy text may be longer or shorter than the label (the web's min-width)
        button.preferredSize = Dimension(size)
        button.minimumSize = Dimension(size)
        val icon = spinner()
        button.icon = icon
        button.disabledIcon = icon
        button.horizontalTextPosition = javax.swing.SwingConstants.TRAILING
        button.text = p.text?.let(::plain)
        // the name a screen reader says stays the action's, whatever the face reads now
        name?.takeIf { it.isNotBlank() }?.let { button.accessibleContext.accessibleName = it }
        button.revalidate()
        button.repaint()
        return true
    }

    /** Puts back what [start] changed; a no-op when [button] is not busy. Safe on a closed view. */
    fun stop(button: AbstractButton) {
        val saved = button.getClientProperty(BUSY) as? Saved ?: return
        runCatching {
            button.putClientProperty(BUSY, null)
            button.text = saved.text
            button.icon = saved.icon
            button.disabledIcon = saved.disabledIcon
            button.horizontalTextPosition = saved.horizontalTextPosition
            button.preferredSize = saved.preferred
            button.minimumSize = saved.minimum
            saved.accessibleName?.let { button.accessibleContext.accessibleName = it }
            button.revalidate()
            button.repaint()
        }
    }

    /** [stop] on the EDT, from wherever the run ends. */
    fun stopLater(button: AbstractButton) {
        if (SwingUtilities.isEventDispatchThread()) stop(button) else SwingUtilities.invokeLater { stop(button) }
    }

    /**
     * A live `${…}` label changed while the button is busy: remembered for [stop] instead of
     * replacing the busy face. False when the button is not busy (the caller sets it as usual).
     */
    fun deferLabel(button: AbstractButton, text: String, accessibleName: String): Boolean {
        val saved = button.getClientProperty(BUSY) as? Saved ?: return false
        saved.text = text
        saved.accessibleName = accessibleName
        button.accessibleContext.accessibleName = accessibleName
        return true
    }
}
