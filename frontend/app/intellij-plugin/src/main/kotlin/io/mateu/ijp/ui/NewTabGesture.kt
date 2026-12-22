package io.mateu.ijp.ui

import java.awt.event.InputEvent
import java.awt.event.MouseEvent

/**
 * "Open in a new tab / window" on the desktop renderer — STUB (design/open-in-new-tab-desktop.md).
 *
 * The web renderers open a navigation in a new browser tab on Ctrl/⌘-click or a middle click
 * (conformance/client/new-tab-gestures.json, the `action` column). Here the same gesture is meant to
 * open the destination in a NEW editor tab (or a detached window with Shift) instead of replacing the
 * current view. This file holds only the gesture rule, replayed over the shared corpus by
 * NewTabGestureConformanceTest; wiring it into menu entries, rows, breadcrumbs and the NavigateTo
 * answer (AppContext.openRoute) is the follow-up the design note describes.
 */
object NewTabGesture {

    /** The parts of a click the rule reads, so the corpus can be replayed without Swing. */
    data class Click(
        val button: Int = 0,
        val ctrl: Boolean = false,
        val meta: Boolean = false,
        val shift: Boolean = false,
        val alt: Boolean = false,
        val consumed: Boolean = false,
    )

    /** A web `MouseEvent.button` value: 0 primary, 1 middle, 2 secondary. */
    const val MIDDLE = 1

    /** True when the click asks for the destination somewhere new, not in place. */
    fun wantsNewTab(c: Click): Boolean {
        if (c.consumed) return false
        if (c.button == MIDDLE) return true
        return c.button == 0 && (c.ctrl || c.meta)
    }

    /** The rule for a Swing mouse event (BUTTON1 primary, BUTTON2 middle). */
    fun wantsNewTab(e: MouseEvent): Boolean = wantsNewTab(
        Click(
            button = when (e.button) { MouseEvent.BUTTON2 -> MIDDLE; MouseEvent.BUTTON3 -> 2; else -> 0 },
            ctrl = e.modifiersEx and InputEvent.CTRL_DOWN_MASK != 0,
            meta = e.modifiersEx and InputEvent.META_DOWN_MASK != 0,
            shift = e.modifiersEx and InputEvent.SHIFT_DOWN_MASK != 0,
            alt = e.modifiersEx and InputEvent.ALT_DOWN_MASK != 0,
            consumed = e.isConsumed,
        ),
    )
}
