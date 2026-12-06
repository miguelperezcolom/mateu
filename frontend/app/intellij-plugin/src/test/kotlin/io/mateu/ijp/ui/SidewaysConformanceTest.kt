package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The sideways corpus (conformance/client/sideways.json): the automatic previous / next of a record
 * opened from a collection. The same file runs in libs/mateu (the reference), Redwood and React
 * Native.
 */
class SidewaysConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpusFile(): File {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/sideways.json")
            if (f.isFile) return f
            dir = dir.parentFile
        }
        error("conformance/client/sideways.json not found above ${File("").absolutePath}")
    }

    private fun strings(n: JsonNode?): List<String?>? =
        n?.takeIf { it.isArray }?.map { if (it.isNull) null else it.asText() }

    private fun pageOf(c: JsonNode) = Sideways.RememberedPage(
        ids = c.path("ids").map { it.asText() },
        routes = strings(c.get("routes")),
        labels = strings(c.get("labels")),
        page = c.path("page").asInt(),
        size = c.path("size").asInt(),
        total = c.get("total")?.takeUnless { it.isNull }?.asLong(),
    )

    private fun stepJson(s: Sideways.Step?): Map<String, Any?>? = when (s) {
        null -> null
        is Sideways.Step.Route -> mapOf("route" to s.route, "label" to s.label)
        is Sideways.Step.Page -> mapOf("page" to s.page, "pick" to s.pick.name.lowercase())
    }

    private fun pickOf(s: String) = if (s == "last") Sideways.Pick.LAST else Sideways.Pick.FIRST

    fun testTheSidewaysCorpus() {
        val corpus = mapper.readTree(corpusFile())
        val failures = ArrayList<String>()
        var count = 0
        for (c in corpus.path("sideways")) {
            count++
            val r = Sideways.sidewaysOf(pageOf(c.path("collection")), c.path("current").asText())
            val actual = mapper.valueToTree<JsonNode>(mapOf("prev" to stepJson(r.prev), "next" to stepJson(r.next)))
            if (actual != c.path("expected")) failures += "${c.path("name").asText()}: expected ${c.path("expected")}, got $actual"
        }
        for (c in corpus.path("landings")) {
            count++
            val f = c.path("fetched")
            val fetched = Sideways.FetchedPage(
                ids = f.path("ids").map { it.asText() },
                routes = strings(f.get("routes")),
                labels = strings(f.get("labels")),
                total = f.get("total")?.takeUnless { it.isNull }?.asLong(),
            )
            val step = Sideways.Step.Page(c.path("step").path("page").asInt(), pickOf(c.path("step").path("pick").asText()))
            val actual = Sideways.landingOf(pageOf(c.path("collection")), c.path("current").asText(), step, fetched)?.route
            val expected = c.path("expected").takeUnless { it.isNull }?.asText()
            if (actual != expected) failures += "landing ${c.path("name").asText()}: expected $expected, got $actual"
        }
        assertTrue("the corpus is not empty", count > 10)
        assertTrue(failures.joinToString("\n", "${failures.size} conformance cases failed:\n"), failures.isEmpty())
    }

    fun testALandingCarriesTheNewPage() {
        val page = Sideways.RememberedPage(listOf("1", "2"), page = 0, size = 2, total = 5)
        val landing = Sideways.landingOf(page, "/items/2", Sideways.Step.Page(1, Sideways.Pick.FIRST), Sideways.FetchedPage(listOf("3", "4")))!!
        assertEquals("/items/3", landing.route)
        assertEquals(1, landing.page.page)
        assertEquals(2, landing.page.size)
        assertEquals(5L, landing.page.total)
    }
}
