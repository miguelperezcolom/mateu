package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import java.util.Locale
import javax.swing.JTextField
import javax.swing.JToggleButton

/** @Multilingual on the desktop: libs/mateu multilingual.ts' rules (same cases) and the widget. */
class MultilingualTest : RenderTestCase() {

    private val m = ObjectMapper()

    fun testTheRulesAreTheWebOnes() {
        val c = Multilingual.configOf(m.readTree("""{"attributes":[{"key":"languages","value":"es, en ,es,"},
            {"key":"translateActionId","value":"translate-description"}]}"""))
        assertEquals(listOf("es", "en"), c.languages)
        assertEquals("translate-description", c.translateActionId)
        assertTrue(c.translatable)
        assertEquals("pt-BR", Multilingual.initialLanguage(listOf("es", "pt-BR"), "pt"))
        assertEquals("es", Multilingual.initialLanguage(listOf("es", "en"), "fr"))
        assertEquals("Table", Multilingual.preferredText(mapOf("es" to " ", "en" to "Table"), "es"))
        assertEquals(mapOf("es" to "Mesa"), Multilingual.withText(mapOf("es" to "Mesa", "en" to "Table"), "en", ""))
        val four = Multilingual.configOf(m.readTree("""{"attributes":{"languages":"es,en,de,fr"}}"""))
        assertEquals(listOf("de", "fr"), Multilingual.translationTargets(four, "es", mapOf("es" to "Mesa", "en" to "Table", "de" to "x"), setOf("de"), false))
        assertEquals(listOf("en", "de", "fr"), Multilingual.translationTargets(four, "es", mapOf("es" to "a", "en" to "b", "de" to "c", "fr" to "d"), emptySet(), true))
        val merged = Multilingual.mergeTranslations(mapOf("es" to "Mesa", "de" to "Tisch"), emptySet(),
            mapOf("en" to "Table", "de" to "X", "fr" to "Y"), Multilingual.snapshotOf(mapOf("es" to "Mesa"), listOf("en", "de")))
        assertEquals(mapOf("es" to "Mesa", "de" to "Tisch", "en" to "Table"), merged.texts)
        assertEquals(setOf("en"), merged.machine)
        assertEquals("Table", Multilingual.readOnlyText(m.readTree("""{"es":"Mesa","en":"Table"}"""), Locale.ENGLISH))
        assertEquals("Traducir", Multilingual.word("translate", Locale.forLanguageTag("es")))
    }

    private val field = """{"type":"FormField","fieldId":"description","label":"Description","dataType":"string",
        "stereotype":"multilingual","attributes":[{"key":"languages","value":"es,en,de"},
        {"key":"translateActionId","value":"translate-description"}]}"""

    fun testTheWidgetEditsALanguageAndAsksForTheOthers() {
        val ctx = context()
        val c = renderFormField(ctx, json(field), json("""{"description":{"es":"Mesa"}}"""), json("{}"))
        val tabs = all(c).filterIsInstance<JToggleButton>().filter { it !is javax.swing.JCheckBox }.toList()
        assertEquals(listOf("ES", "EN", "DE"), tabs.map { it.text })
        tabs[0].doClick() // whatever the machine's locale: Spanish on screen
        val input = all(c).filterIsInstance<JTextField>().single()
        assertEquals("Mesa", input.text)
        input.text = "Mesa grande"
        assertEquals(mapOf("es" to "Mesa grande"), ctx.currentComponentState["description"])
        buttons(c).first { it.text == Multilingual.word("translate") }.doClick()
        awaitRequests(1)
        assertEquals("translate-description", server.actionIds().single())
        assertEquals("Mesa grande", lastParameters().path("_text").asText())
        assertEquals("es", lastParameters().path("_from").asText())
        assertEquals(listOf("en", "de"), lastParameters().path("_targets").map { it.asText() })
    }

    fun testReadOnlyReadsAsOneText() {
        val ro = json("""{"fieldId":"description","label":"Description","dataType":"string","stereotype":"multilingual","readOnly":true}""")
        assertEquals("Mesa", ReadOnlyValues.textOf(ro, json("""{"es":"Mesa"}""")))
    }
}
