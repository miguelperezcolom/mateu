package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The client conformance corpus of tab paths (conformance/client/tab-paths.json): which tab a strip
 * opens from a path (`selected`) and which URL selecting a key yields (`paths`). The same file runs
 * in libs/mateu (the reference), Redwood and React Native.
 */
class TabPathsConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpusFile(): File {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/tab-paths.json")
            if (f.isFile) return f
            dir = dir.parentFile
        }
        error("conformance/client/tab-paths.json not found above ${File("").absolutePath}")
    }

    private fun strings(node: JsonNode): List<String?> = node.map { if (it.isNull) null else it.asText() }

    fun testSelected() {
        val corpus = mapper.readTree(corpusFile())
        val failures = ArrayList<String>()
        var count = 0
        for (c in corpus.path("selected")) {
            count++
            val actual = TabPaths.tabPathIndex(c.path("path").asText(), strings(c.path("ancestors")), strings(c.path("keys")))
            val expected = c.path("expected").asInt()
            if (actual != expected) failures += "${c.path("name").asText()}: expected $expected, got $actual"
        }
        assertTrue("the corpus is not empty", count > 5)
        assertTrue(failures.joinToString("\n", "${failures.size} cases failed:\n"), failures.isEmpty())
    }

    fun testPaths() {
        val corpus = mapper.readTree(corpusFile())
        val failures = ArrayList<String>()
        var count = 0
        for (c in corpus.path("paths")) {
            count++
            val actual = TabPaths.tabPathRoute(
                c.path("path").asText(), strings(c.path("ancestors")), strings(c.path("keys")), c.path("key").asText(),
            )
            val expected = c.path("expected").asText()
            if (actual != expected) failures += "${c.path("name").asText()}: expected $expected, got $actual"
        }
        assertTrue("the corpus is not empty", count > 5)
        assertTrue(failures.joinToString("\n", "${failures.size} cases failed:\n"), failures.isEmpty())
    }

    fun testInitialIndexPrefersThePathThenActiveThenTheFirst() {
        val keys = listOf("prices", "offers")
        assertEquals(1, TabPaths.initialIndex("hotels/42/conditions/offers", listOf("conditions"), keys, listOf(true, false)))
        assertEquals(1, TabPaths.initialIndex("hotels/42", listOf("conditions"), keys, listOf(false, true)))
        assertEquals(0, TabPaths.initialIndex("", emptyList(), keys, listOf(false, false)))
        assertEquals(1, TabPaths.initialIndex(null, emptyList(), listOf(null, null), listOf(false, true)))
    }
}
