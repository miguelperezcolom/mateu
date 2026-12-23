package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import java.util.Locale
import junit.framework.TestCase

/**
 * The back-office wave 1 client corpora — conformance/client/density.json, tone-rules.json and
 * group-span.json — the same files libs/mateu (the reference), Redwood and React Native run — plus
 * the summary band's text over the summary-band golden (conformance/cases/summary-band).
 */
class BackOfficeConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun file(path: String): File {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, path)
            if (f.isFile) return f
            dir = dir.parentFile
        }
        error("$path not found above ${File("").absolutePath}")
    }

    private fun corpus(name: String): JsonNode = mapper.readTree(file("conformance/client/$name"))

    private fun textOrNull(n: JsonNode): String? = if (n.isNull || n.isMissingNode) null else n.asText()

    fun testTheKpiTrendCorpus() {
        val failures = ArrayList<String>()
        val cases = corpus("kpi-trend.json").path("cases")
        for (c in cases) {
            val got = TrendLook.of(textOrNull(c.path("trend")), textOrNull(c.path("label")), c.path("lowerIsBetter").asBoolean(false), c.path("delta").asBoolean(false))
            val want = TrendLook.Look(c.path("expected").path("direction").asText(), c.path("expected").path("tone").asText())
            if (got != want) failures += "${c.path("name").asText()}: expected $want, got $got"
        }
        assertTrue("the corpus is not empty", cases.size() > 10)
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testTheBarCellsCorpus() {
        val failures = ArrayList<String>()
        val cases = corpus("bar-cells.json").path("cases")
        for (c in cases) {
            val got = BarCell.geometry(c.path("value"))
            val e = c.path("expected")
            val want = if (e.isNull) null else BarCell.Geometry(e.path("left").asDouble(), e.path("width").asDouble(), textOrNull(e.path("tone")), e.path("label").asText())
            if (got != want) failures += "${c.path("name").asText()}: expected $want, got $got"
        }
        assertTrue("the corpus is not empty", cases.size() > 10)
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testTheDensityCorpus() {
        val failures = ArrayList<String>()
        val cases = corpus("density.json").path("cases")
        for (c in cases) {
            val got = Density.choose(textOrNull(c.path("appDensity")), c.path("densityToggle").asBoolean(false), textOrNull(c.path("stored")))
            // no dense level in the IDE: a dense app is drawn compact
            val expected = c.path("expectedWithoutDense").takeIf { !it.isMissingNode }?.asText() ?: c.path("expected").asText()
            if (got != expected) failures += "${c.path("name").asText()}: expected $expected, got $got"
        }
        assertTrue("the corpus is not empty", cases.size() > 5)
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testTheToneRulesCorpus() {
        val corpus = corpus("tone-rules.json")
        val failures = ArrayList<String>()
        for (c in corpus.path("cells")) {
            val column = c.path("column")
            val id = column.path("id").asText()
            val row = c.path("row")
            val tone = ListingTones.cellTone(column, id, row)
            val icon = ListingTones.cellIcon(column, id, row)
            val exp = c.path("expected")
            val expIcon = exp.path("icon").takeIf { it.isObject }?.let {
                ListingTones.CellIcon(it.path("icon").asText(), textOrNull(it.path("tone")), it.path("label").asText())
            }
            if (tone != textOrNull(exp.path("tone")) || icon != expIcon) {
                failures += "cell ${c.path("name").asText()}: expected $exp, got tone=$tone icon=$icon"
            }
        }
        for (c in corpus.path("rows")) {
            val got = ListingTones.rowTone(c.path("listing"), c.path("row"))
            if (got != textOrNull(c.path("expected"))) failures += "row ${c.path("name").asText()}: expected ${c.path("expected")}, got $got"
        }
        assertTrue("the corpus is not empty", corpus.path("cells").size() > 5 && corpus.path("rows").size() > 3)
        assertTrue(failures.joinToString("\n", "${failures.size} conformance cases failed:\n"), failures.isEmpty())
    }

    fun testTheGroupSpanCorpus() {
        val failures = ArrayList<String>()
        val cases = corpus("group-span.json").path("cases")
        for (c in cases) {
            val got = GroupSpan.marks(
                c.path("groupBy").asText(),
                c.path("groupColumns").map { it.asText() },
                c.path("rows").toList(),
            )
            val expected = c.path("expected").map { GroupSpan.Mark(it.path("start").asBoolean(), it.path("blank").map { b -> b.asText() }) }
            if (got != expected) failures += "${c.path("name").asText()}: expected $expected, got $got"
        }
        assertTrue("the corpus is not empty", cases.size() > 3)
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testTheSummaryBandOfTheGolden() {
        val golden = mapper.readTree(file("conformance/cases/summary-band/expected.json"))
        val summary = golden.path("fragments").path(0).path("data").path("crud").path("summary")
        val lines = SummaryBand.lines(summary, Locale.US)
        assertEquals(
            listOf(SummaryBand.Line("EUR", "Amount 12.50 · Invoice 2"), SummaryBand.Line("USD", "Amount 4.00 · Invoice —")),
            lines,
        )
        assertEquals("1.234,50", SummaryBand.valueText(mapper.readTree("1234.5"), "money", Locale.GERMANY))
        assertEquals("3", SummaryBand.valueText(mapper.readTree("2.6"), "integer", Locale.US))
        assertEquals("2.25", SummaryBand.valueText(mapper.readTree("2.25"), "number", Locale.US))
        assertTrue(SummaryBand.lines(null).isEmpty())
        // a line without a label: the totals line alone
        val unlabelled = mapper.readTree("""{"lines":[{"values":[{"label":"Total","value":5,"dataType":"integer"}]}]}""")
        assertEquals(listOf(SummaryBand.Line(null, "Total 5")), SummaryBand.lines(unlabelled, Locale.US))
    }

    fun testTheBackOfficeWordsSpeakEveryLanguage() {
        assertEquals(ChromeLanguage.LANGUAGES.toSet(), ChromeLanguage.BACK_OFFICE_TEXTS.keys)
        assertEquals("Compact view", ChromeLanguage.backOfficeTexts(Locale.forLanguageTag("ja")).compactView)
        assertEquals("Resumen", ChromeLanguage.backOfficeTexts(Locale.forLanguageTag("es-ES")).summary)
        for (lang in ChromeLanguage.LANGUAGES) {
            val t = ChromeLanguage.backOfficeTexts(Locale.forLanguageTag(lang))
            assertTrue(t.compactView.isNotBlank() && t.summary.isNotBlank())
            if (lang != "en") assertFalse("$lang still English", t.summary == "Summary")
        }
    }

    fun testTheCompactViewSwitchStoresTheChoiceAndRedraws() {
        val session = io.mateu.ijp.state.AppSession("http://localhost:1")
        session.appDensity = null
        session.densityToggle = true
        var redraws = 0
        session.onDensityChanged = { redraws++ }
        try {
            Density.store(false)
            session.density = Density.applied(null, true)
            val box = compactViewToggle(session) as javax.swing.JCheckBox
            assertFalse(box.isSelected)
            box.doClick()
            assertEquals("compact", session.density)
            assertTrue(session.compact)
            assertEquals(1, redraws)
            // without the switch the stored choice is ignored
            assertEquals("default", Density.applied(null, false))
        } finally {
            UserPrefs.unset(Density.PREF_KEY)
        }
    }
}
