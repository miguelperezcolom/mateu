package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The client conformance corpus of the trail (conformance/client/trail-crumbs.json): the
 * breadcrumb drawn from the server's `_trail`. The same file runs in libs/mateu (the reference),
 * Redwood and React Native.
 */
class TrailCrumbsConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpusFile(): File {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/trail-crumbs.json")
            if (f.isFile) return f
            dir = dir.parentFile
        }
        error("conformance/client/trail-crumbs.json not found above ${File("").absolutePath}")
    }

    fun testTheTrailCrumbsCorpus() {
        val corpus = mapper.readTree(corpusFile())
        val failures = ArrayList<String>()
        var count = 0
        for (c in corpus.path("cases")) {
            count++
            val seen = TrailCrumbs.Seen()
            c.path("seen").fields().forEach { (route, title) -> seen.note(route, title.asText()) }
            val pageTitle = c.get("pageTitle")?.asText()
            val actual = TrailCrumbs.crumbsOf(c.path("trail"), pageTitle) { seen.titleOf(it) }
            val expected = c.path("expected").map {
                TrailCrumbs.Crumb(it.path("text").asText(), it.get("route")?.asText())
            }
            if (actual != expected) failures += "${c.path("name").asText()}: expected $expected, got $actual"
        }
        assertTrue("the corpus has cases", count > 0)
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }
}
