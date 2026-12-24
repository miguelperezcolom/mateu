package io.mateu.ijp.ui

import io.mateu.ijp.state.AppSession
import java.awt.Window
import javax.swing.JDialog

/** The dialogs and drawers a UI opened over the IDE: they show its data, so they close with its sign-in. */
object UiWindows {
    private const val KEY = "io.mateu.ui.window"

    fun mark(dialog: JDialog, session: AppSession? = null) = dialog.rootPane.putClientProperty(KEY, session ?: KEY)

    /** Closes the ones of [session] and any over [frame] (the project's window: a remote UI embedded in it). */
    fun close(session: AppSession?, frame: Window?) = Window.getWindows().filterIsInstance<JDialog>().filter { dialog ->
        val of = dialog.rootPane.getClientProperty(KEY) ?: return@filter false
        of === session || (frame != null && generateSequence<Window>(dialog) { it.owner }.any { it === frame })
    }.forEach { it.dispose() }
}
