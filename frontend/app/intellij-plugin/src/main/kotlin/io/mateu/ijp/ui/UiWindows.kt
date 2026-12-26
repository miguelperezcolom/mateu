package io.mateu.ijp.ui

import io.mateu.ijp.state.AppSession
import java.awt.Window
import javax.swing.JDialog
import javax.swing.JRootPane

/** The dialogs and drawers a UI opened over the IDE: they show its data, so they close with its sign-in. */
object UiWindows {
    private const val KEY = "io.mateu.ui.window"

    fun mark(dialog: JDialog, session: AppSession? = null) = dialog.rootPane.putClientProperty(KEY, session ?: KEY)

    /** Closes the ones of [session] and any over [frame] (the project's window: a remote UI embedded in it). */
    fun close(session: AppSession?, frame: Window?) = Window.getWindows().filterIsInstance<JDialog>().filter { dialog ->
        isOf(dialog.rootPane, session) { frame != null && generateSequence<Window>(dialog) { it.owner }.any { it === frame } }
    }.forEach { step { it.dispose() } }

    /** One step of closing what somebody had open: if it fails, the next ones still run. */
    fun step(work: () -> Unit) {
        runCatching(work).onFailure { println("[Mateu] closing the screens: ${it.javaClass.simpleName}") }
    }

    /** [root] is null for a dialog of the IDE's own that was closed: it takes its root pane away, and AWT still lists it. */
    internal fun isOf(root: JRootPane?, session: AppSession?, overFrame: () -> Boolean): Boolean {
        val of = root?.getClientProperty(KEY) ?: return false
        return of === session || overFrame()
    }
}
