package io.mateu.ijp.ui

import javax.swing.JRootPane
import junit.framework.TestCase

/** Which dialogs close with a sign-in (a real dialog needs a screen: the rule only). */
class UiWindowsTest : TestCase() {

    fun testADialogTheIdeAlreadyClosedHasNoRootPane() {
        assertFalse(UiWindows.isOf(null, null) { true })
    }

    fun testTheIdesOwnDialogsStay() {
        assertFalse(UiWindows.isOf(JRootPane(), null) { true })
    }

    fun testAMarkedOneOverTheProjectsWindowCloses() {
        val root = JRootPane().apply { putClientProperty("io.mateu.ui.window", "io.mateu.ui.window") }
        assertTrue(UiWindows.isOf(root, null) { true })
        assertFalse(UiWindows.isOf(root, null) { false })
    }
}
