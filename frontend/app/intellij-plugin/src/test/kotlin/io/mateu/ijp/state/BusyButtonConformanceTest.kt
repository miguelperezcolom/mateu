package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The busy-button corpus (conformance/client/busy-button.json) — the same file libs/mateu, Redwood
 * and React Native run: what a pressed control shows while its action runs, what is announced, and
 * whether the page-wide veil comes.
 */
class BusyButtonConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpus(): JsonNode {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/busy-button.json")
            if (f.isFile) return mapper.readTree(f)
            dir = dir.parentFile
        }
        error("conformance/client/busy-button.json not found above ${File("").absolutePath}")
    }

    fun testTheCorpus() {
        val cases = corpus().path("cases")
        assertTrue(cases.size() > 0)
        for (c in cases) {
            val a = c.path("asked")
            val e = c.path("expected")
            assertEquals(
                c.path("name").asText(),
                BusyPresentation(
                    busy = e.path("busy").asBoolean(),
                    text = e.path("text").textValue(),
                    announce = e.path("announce").textValue(),
                    veil = BusyVeil.valueOf(e.path("veil").asText().uppercase()),
                ),
                busyPresentation(a.path("action").takeIf { it.isObject }, a.path("label").textValue(), a.path("pressed").asBoolean()),
            )
        }
    }
}
