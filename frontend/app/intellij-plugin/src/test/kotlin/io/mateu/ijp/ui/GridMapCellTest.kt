package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import junit.framework.TestCase

/** A free-form map cell (a row record's Map<String, String>) reads as its entries, like the web. */
class GridMapCellTest : TestCase() {

    private val json = ObjectMapper()
    private val column = json.readTree("""{"id": "attributes"}""")

    fun testAMapReadsAsItsEntries() {
        assertEquals("value: 4, max: 5", GridTables.cellText(json.readTree("""{"value": "4", "max": "5"}"""), column))
    }

    fun testAnEmptyMapReadsAsNothing() {
        assertEquals("", GridTables.cellText(json.readTree("{}"), column))
    }

    fun testAnOptionKeepsItsLabel() {
        assertEquals("Open", GridTables.cellText(json.readTree("""{"value": "OPEN", "label": "Open"}"""), column))
    }
}
