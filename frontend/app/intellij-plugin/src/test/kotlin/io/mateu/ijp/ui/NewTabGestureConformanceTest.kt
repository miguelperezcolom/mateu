package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/** Replays conformance/client/new-tab-gestures.json (its `action` column) over [NewTabGesture]. */
class NewTabGestureConformanceTest : TestCase() {

    private fun file(path: String): File {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, path)
            if (f.isFile) return f
            dir = dir.parentFile
        }
        error("$path not found above ${File("").absolutePath}")
    }

    fun testTheSharedCorpus() {
        val corpus = ObjectMapper().readTree(file("conformance/client/new-tab-gestures.json"))
        val failures = corpus.path("cases").mapNotNull { case ->
            val e = case.path("event")
            val click = NewTabGesture.Click(
                button = e.path("button").asInt(0),
                ctrl = e.path("ctrlKey").asBoolean(false),
                meta = e.path("metaKey").asBoolean(false),
                shift = e.path("shiftKey").asBoolean(false),
                alt = e.path("altKey").asBoolean(false),
                consumed = e.path("defaultPrevented").asBoolean(false),
            )
            val expected = case.path("action").asText() == "newTab"
            if (NewTabGesture.wantsNewTab(click) == expected) null else case.path("name").asText()
        }
        assertTrue(failures.joinToString("\n", "${failures.size} cases failed:\n"), failures.isEmpty())
    }
}
