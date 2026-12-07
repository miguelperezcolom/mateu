package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The colour-scheme corpus (conformance/client/color-scheme.json) — the same file libs/mateu, the
 * React shells and React Native run. The desktop only reports the choice (the IDE theme is the user's).
 */
class ColorSchemeChoiceConformanceTest : TestCase() {

    private fun corpus(): JsonNode {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/color-scheme.json")
            if (f.isFile) return ObjectMapper().readTree(f)
            dir = dir.parentFile
        }
        error("conformance/client/color-scheme.json not found above ${File("").absolutePath}")
    }

    private fun JsonNode.str(field: String): String? = get(field)?.takeIf { it.isTextual }?.asText()

    fun testEveryCase() {
        val failures = ArrayList<String>()
        for (c in corpus().path("cases")) {
            val choice = ColorSchemeChoice.choose(c.str("stored"), c.str("appDefault"), c.path("deviceDark").asBoolean())
            val expected = ColorSchemeChoice.Choice(c.path("applied").asText(), c.path("followsDevice").asBoolean(), c.path("afterToggle").asText())
            if (choice != expected) failures += "${c.path("name").asText()}: expected $expected, got $choice"
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testOnlyLightOrDarkIsAnAppDefault() {
        assertEquals("dark", ColorSchemeChoice.appDefault("dark"))
        assertNull(ColorSchemeChoice.appDefault("system"))
        assertNull(ColorSchemeChoice.appDefault(null))
    }
}
