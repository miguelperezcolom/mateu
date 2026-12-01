package io.mateu.ijp.api

import junit.framework.TestCase

/** The request's origin ([ActionOrigin]): the caller's say, else silent = a trigger, else a press. */
class ActionOriginTest : TestCase() {

    fun testTheCallersSayWinsElseSilentIsATrigger() {
        assertEquals(ActionOrigin.SHORTCUT, ActionOrigin.defaultFor(ActionOrigin.SHORTCUT, silent = false))
        assertEquals(ActionOrigin.TRIGGER, ActionOrigin.defaultFor(null, silent = true))
        assertEquals(ActionOrigin.CLICK, ActionOrigin.defaultFor(null, silent = false))
    }

    fun testBlankMembersAreNotSent() {
        assertEquals(mapOf("kind" to "click", "controlId" to "save"), ActionOrigin("click", "save", " ").toWire())
    }
}
