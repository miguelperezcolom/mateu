package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The client conformance corpus of row routes (conformance/client/row-routes.json): where a click
 * on a listing row goes — the rowRoute template against the row and the listing's scopes, resolved
 * against the route on screen. The same file runs in libs/mateu (the reference), Redwood and React
 * Native. Each case runs twice: the scopes as Jackson nodes (the wire) and as plain maps.
 */
class RowRoutesConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpusFile(): File {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/row-routes.json")
            if (f.isFile) return f
            dir = dir.parentFile
        }
        error("conformance/client/row-routes.json not found above ${File("").absolutePath}")
    }

    fun testTheRowRouteCorpus() {
        val corpus = mapper.readTree(corpusFile())
        val failures = ArrayList<String>()
        var count = 0
        for (c in corpus.path("cases")) {
            val name = c.path("name").asText()
            val expected = c.path("expected").takeUnless { it.isNull }?.asText()
            val asNodes = RowOpen.Scope(c.get("state"), c.get("data"), c.get("route"))
            val asMaps = RowOpen.Scope(
                c.get("state")?.let { mapper.convertValue(it, Map::class.java) },
                c.get("data")?.let { mapper.convertValue(it, Map::class.java) },
                c.get("route")?.let { mapper.convertValue(it, Map::class.java) },
            )
            for ((shape, scope) in listOf("nodes" to asNodes, "maps" to asMaps)) {
                count++
                val actual = try {
                    RowOpen.routeOf(c.path("template").asText(), c.path("row"), scope, c.path("current").asText())
                        ?.let { if (RowOpen.isExternal(it)) it else it.trimStart('/') }
                } catch (e: Exception) {
                    "error ${e.message}"
                }
                if (actual != expected) failures += "$name [$shape]: expected $expected, got $actual"
            }
        }
        assertTrue("the corpus is not empty", count > 10)
        assertTrue(failures.joinToString("\n", "${failures.size} conformance cases failed:\n"), failures.isEmpty())
    }

    fun testTheRouteScopeFallsBackToTheViewData() {
        val data = mapper.readTree("""{"_routeParams":{"customerId":"acme"}}""")
        assertEquals(
            "customers/acme/orders/1",
            RowOpen.routeOf("/customers/${'$'}{route.customerId}/orders/${'$'}{row.id}", mapper.readTree("""{"id":1}"""), RowOpen.Scope(data = data), "/x"),
        )
    }
}
