package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import junit.framework.TestCase

class GridSelectionTest : TestCase() {
    fun testTheSelectedRowsInModelOrderAsMaps() {
        val mapper = ObjectMapper()
        val rows = mapper.readTree("""[{"id":1,"room":"Double"},{"id":2,"room":"Single"},{"id":3,"room":"Suite"}]""").toList()
        val picked = GridSelection.rows(listOf(2, 0, 9), rows, mapper)
        assertEquals(listOf(1, 3), picked.map { it["id"] })
        assertEquals("Double", picked[0]["room"])
    }
}
