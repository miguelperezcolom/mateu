package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The client conformance corpus of multi-line listing rows (conformance/client/listing-lines.json):
 * which «Label: value» pairs the extra lines (`@Line(n)`, n > 1) of a row show and their text. The
 * same file runs in libs/mateu (the reference), Redwood and React Native.
 */
class ListingLinesConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpusFile(): File {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/listing-lines.json")
            if (f.isFile) return f
            dir = dir.parentFile
        }
        error("conformance/client/listing-lines.json not found above ${File("").absolutePath}")
    }

    fun testTheListingLinesCorpus() {
        val corpus = mapper.readTree(corpusFile())
        val failures = ArrayList<String>()
        var count = 0
        for (c in corpus.path("cases")) {
            count++
            val name = c.path("name").asText()
            val columns = c.path("columns").map { col ->
                ListingLines.Column(
                    id = col.path("id").asText(),
                    label = col.path("label").asText(),
                    line = col.path("line").takeIf { it.isNumber }?.asInt() ?: 1,
                    valueLabels = col.path("valueLabels").takeIf { it.isObject }
                        ?.properties()?.associate { (k, v) -> k to v.asText() } ?: emptyMap(),
                )
            }
            val expected = c.path("expected").map { line ->
                line.map { p -> ListingLines.Pair(p.path("id").asText(), p.path("label").asText(), p.path("text").asText()) }
            }
            val actual = try {
                ListingLines.rowLines(columns, c.path("row"))
            } catch (e: Exception) {
                listOf(listOf(ListingLines.Pair("error", "error", e.toString())))
            }
            if (actual != expected) failures += "$name: expected $expected, got $actual"
        }
        assertTrue("the corpus is not empty", count > 5)
        assertTrue(failures.joinToString("\n", "${failures.size} conformance cases failed:\n"), failures.isEmpty())
    }

    fun testLineOneKeepsTheColumnsWithoutALine() {
        val split = ListingLines.splitLines(listOf("a" to null, "b" to 2, "c" to 1, "d" to 3, "e" to 2)) { it.second }
        assertEquals(listOf("a", "c"), split.first.map { it.first })
        assertEquals(listOf(listOf("b", "e"), listOf("d")), split.extra.map { l -> l.map { it.first } })
        assertTrue(ListingLines.isMultiLine(listOf(null, 2)))
        assertFalse(ListingLines.isMultiLine(listOf(null, 1)))
    }

    fun testAPairReadsWholeAsLabelColonValue() {
        assertEquals("Agency: Viajes Sol", ListingLines.pairTitle(ListingLines.Pair("agency", "Agency", "Viajes Sol")))
    }
}
