package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/** The badge of a tab (conformance/client/tab-badge.json), the same cases the web and mobile run. */
class HeaderTonesConformanceTest : TestCase() {

    private fun corpus(): JsonNode {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/tab-badge.json")
            if (f.isFile) return ObjectMapper().readTree(f)
            dir = dir.parentFile
        }
        error("conformance/client/tab-badge.json not found above ${File("").absolutePath}")
    }

    fun testTheCorpus() {
        val cases = corpus().path("tabBadge")
        assertTrue(cases.size() > 0)
        for (c in cases) {
            val badge = c.path("badge").takeIf { !it.isNull }?.asText()
            val tone = c.path("tone").takeIf { !it.isNull }?.asText()
            assertEquals("$c", c.path("text").asText(), tabBadgeText(badge, tone))
            assertEquals("$c", c.path("shownTone").takeIf { !it.isNull }?.asText()?.uppercase(), headerTone(tone)?.name)
        }
    }
}
