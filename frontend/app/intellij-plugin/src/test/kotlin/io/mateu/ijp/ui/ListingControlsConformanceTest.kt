package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The listing-controls corpus (conformance/client/listing-controls.json) — the same file libs/mateu,
 * Redwood and React Native run: the page size a search asks for and the quick-filter split.
 */
class ListingControlsConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpus(): JsonNode {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/listing-controls.json")
            if (f.isFile) return mapper.readTree(f)
            dir = dir.parentFile
        }
        error("conformance/client/listing-controls.json not found above ${File("").absolutePath}")
    }

    private fun JsonNode.int(field: String): Int? = get(field)?.takeIf { it.isNumber }?.asInt()
    private fun JsonNode.str(field: String): String? = get(field)?.takeIf { it.isTextual }?.asText()

    fun testTheConstantsMatch() {
        val p = corpus().path("pageSize")
        assertEquals(p.path("fallback").asInt(), ListingControls.FALLBACK)
        assertEquals(p.path("max").asInt(), ListingControls.MAX)
        assertEquals(p.path("standardOptions").map { it.asInt() }, ListingControls.STANDARD_OPTIONS)
    }

    fun testTheEffectivePageSize() {
        val failures = ArrayList<String>()
        for (c in corpus().path("pageSize").path("effective")) {
            val actual = ListingControls.effectivePageSize(c.int("asked"), c.str("url"), c.int("declared"), c.int("served"))
            if (actual != c.path("expected").asInt()) failures += "${c.path("name").asText()}: expected ${c.path("expected")}, got $actual"
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testThePickerOptions() {
        val failures = ArrayList<String>()
        for (c in corpus().path("pageSize").path("options")) {
            val actual = ListingControls.sizeOptions(c.int("declared"), c.int("current"))
            val expected = c.path("expected").map { it.asInt() }
            if (actual != expected) failures += "$c: expected $expected, got $actual"
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testTheUrlParam() {
        val failures = ArrayList<String>()
        for (c in corpus().path("pageSize").path("urlParam")) {
            val actual = ListingControls.urlSizeParam(c.path("size").asInt(), c.int("declared"))
            val expected = c.str("expected")
            if (actual != expected) failures += "$c: expected $expected, got $actual"
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testTheQuickFilterSplit() {
        val failures = ArrayList<String>()
        for (c in corpus().path("quickFilters").path("cases")) {
            @Suppress("UNCHECKED_CAST")
            val state = mapper.convertValue(c.path("state"), Map::class.java) as Map<String, Any?>
            val split = ListingControls.split(c.path("filters").toList(), state)
            val name = c.path("name").asText()
            fun check(what: String, actual: List<String>) {
                val expected = c.path(what).map { it.asText() }
                if (actual != expected) failures += "$name / $what: expected $expected, got $actual"
            }
            check("inline", split.inline.map(ListingControls::idOf))
            check("panel", split.panel.map(ListingControls::idOf))
            check("chips", split.chips)
            if (c.has("inlineKeys")) check("inlineKeys", split.inlineKeys)
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }
}
