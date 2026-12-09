package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import junit.framework.TestCase

/** A listing row changed on this computer and not yet accepted says so after its link (offline-sync.md §7). */
class NotSyncedMarkTest : TestCase() {
    private val mapper = ObjectMapper()

    fun testOnlyARowTheOfflineSessionMarkedCarriesTheMark() {
        assertTrue(NotSyncedMark.isMarked(mapper.readTree("""{"id":"1","_mateuNotSynced":"changed"}""")))
        assertFalse(NotSyncedMark.isMarked(mapper.readTree("""{"id":"1"}""")))
        assertFalse(NotSyncedMark.isMarked(mapper.readTree("""{"id":"1","_mateuNotSynced":null}""")))
        assertFalse(NotSyncedMark.isMarked(null))
        assertEquals("Fix pump  · Sin sincronizar", NotSyncedMark.text("Fix pump", "Sin sincronizar"))
    }
}
