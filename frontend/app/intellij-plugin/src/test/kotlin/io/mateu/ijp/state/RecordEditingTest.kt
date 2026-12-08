package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import junit.framework.TestCase

/** Record editing across levels (design A2/A5): bound overlays, one Save, lazy tabs — the pure rules. */
class RecordEditingTest : TestCase() {

    private val mapper = ObjectMapper()
    private fun json(s: String): JsonNode = mapper.readTree(s)

    fun testABoundOverlayNamesItsPathAndClaimsApplyAndCancel() {
        assertEquals("prices-roomRates", BoundOverlays.pathOf(json("""{"type":"Dialog","boundStatePath":"prices-roomRates"}""")))
        assertNull(BoundOverlays.pathOf(json("""{"type":"Dialog"}""")))
        assertNull(BoundOverlays.pathOf(json("""{"type":"Drawer","boundStatePath":"  "}""")))
        assertTrue(BoundOverlays.claims("bound-apply"))
        assertTrue(BoundOverlays.claims("bound-cancel"))
        assertFalse(BoundOverlays.claims("save"))
    }

    fun testApplyWritesTheOverlayStateUnderThePathLeavingMarkersOut() {
        val applied = BoundOverlays.applied("prices-roomRates", mapOf("doubleRoom" to 120, "rates" to listOf(1, 2), "_embeddedMediator" to true))
        assertEquals(mapOf("prices-roomRates-doubleRoom" to 120, "prices-roomRates-rates" to listOf(1, 2)), applied)
    }

    fun testApplyKeepsANestedObjectOfTheHostConsistent() {
        val host = HashMap<String, Any?>()
        host["name"] = "Hotel"
        host["prices"] = json("""{"roomRates":{"doubleRoom":100,"single":80},"currency":"EUR"}""")
        BoundOverlays.writeInto(host, "prices-roomRates", mapOf("doubleRoom" to 120, "_x" to 1), mapper)
        assertEquals(120, host["prices-roomRates-doubleRoom"])
        val nested = host["prices"] as JsonNode
        assertEquals(120, nested.path("roomRates").path("doubleRoom").asInt())
        assertEquals(80, nested.path("roomRates").path("single").asInt())
        assertEquals("EUR", nested.path("currency").asText())
        assertFalse(nested.path("roomRates").has("_x"))
    }

    fun testApplyCreatesNoNestedObjectWhereTheHostHasNone() {
        val host = HashMap<String, Any?>(mapOf("prices" to mapOf("currency" to "EUR")))
        BoundOverlays.writeInto(host, "prices-roomRates", mapOf("doubleRoom" to 120), mapper)
        assertEquals(mapOf("currency" to "EUR"), host["prices"])
        assertEquals(120, host["prices-roomRates-doubleRoom"])
        val maps = HashMap<String, Any?>(mapOf("prices" to mapOf("roomRates" to mapOf("doubleRoom" to 1))))
        BoundOverlays.writeInto(maps, "prices-roomRates", mapOf("doubleRoom" to 2), mapper)
        assertEquals(mapOf("roomRates" to mapOf("doubleRoom" to 2)), maps["prices"])
    }

    fun testAnIslandsHostSaveKeyComesFromItsInitialDataElseItsRoute() {
        assertEquals("allotment", HostSaveIslands.keyOf(json("""{"_hostSave":"allotment"}"""), null))
        assertEquals("conditions-allotment", HostSaveIslands.keyOf(null,
            "/_level/Conditions/conditions-allotment?_embeddedMediator=1&_lazy=1&_level=1&_hostSave=conditions-allotment"))
        assertNull(HostSaveIslands.keyOf(json("""{"_embeddedMediator":true}"""), "/cardex?_embeddedMediator=1"))
        assertTrue(HostSaveIslands.isLazy("/_level/H/a?_embeddedMediator=1&_lazy=1"))
        assertFalse(HostSaveIslands.isLazy("/_level/H/a?_embeddedMediator=1"))
        assertFalse(HostSaveIslands.isLazy(null))
    }

    fun testASavePostsTheLoadedIslandsUnderTheirKeys() {
        val host = mapOf<String, Any?>("name" to "Hotel")
        assertSame(host, HostSaveIslands.withIslands(host, emptyList()))
        val posted = HostSaveIslands.withIslands(host, listOf(
            HostSaveIslands.Loaded("allotment", mapOf("released" to 12, "_level" to true)),
            HostSaveIslands.Loaded("offers", mapOf("headline" to "Last minute", "_hostSave" to "offers")),
        ))
        assertEquals("Hotel", posted["name"])
        @Suppress("UNCHECKED_CAST")
        val islands = posted["_islands"] as Map<String, Map<String, Any?>>
        assertEquals(12, islands["allotment"]?.get("released"))
        assertEquals("allotment", islands["allotment"]?.get("_hostSave"))
        assertEquals("Last minute", islands["offers"]?.get("headline"))
    }

    fun testALazyTabIsBuiltTheFirstTimeItIsSelectedOnly() {
        val panels = LazyPanels(listOf(false, true, true))
        assertTrue(panels.isBuilt(0))
        assertFalse(panels.isBuilt(1))
        assertFalse(panels.select(0))
        assertTrue(panels.select(1))
        assertTrue(panels.isBuilt(1))
        assertFalse("kept once built", panels.select(1))
        assertFalse(panels.isBuilt(2))
        assertFalse(panels.select(7))
    }
}
