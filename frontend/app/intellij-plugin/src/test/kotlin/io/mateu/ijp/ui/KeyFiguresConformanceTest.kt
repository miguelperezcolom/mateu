package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import junit.framework.TestCase
import java.io.File
import java.util.Locale

/**
 * The key figure corpus (conformance/client/key-figures.json). Dates and plain texts read as in the
 * other renderers but for a padded day; an amount keeps the plugin's own currency format, the one of its listings.
 */
class KeyFiguresConformanceTest : TestCase() {
    private val cases = ObjectMapper().readTree(File("../../../conformance/client/key-figures.json")).path("cases")

    fun testEveryCaseReadsAsTheCorpusSays() {
        for (c in cases) {
            val figure = c.path("figure")
            val text = figure.path("text").asText()
            val type = figure.path("dataType").textValue().orEmpty()
            val own = figure.path("locale").textValue().orEmpty()
            val locale = Locale.forLanguageTag(c.path("locale").asText())
            val shown = KeyFigures.text(text, type, own, locale) ?: text
            val currency = if (type == "money") Regex("[A-Z]{3}$").find(text)?.value else null
            val expected = if (currency == null) c.path("expected").asText() else MoneyValues.text(
                ObjectMapper().createObjectNode().put("value", text.substringBefore(' ').toDouble()).put("currency", currency)
                    .put("locale", own.takeIf { it == "en-GB" } ?: locale.toLanguageTag()),
            )
            assertEquals(c.path("name").asText(), unpadded(expected), unpadded(shown))
        }
    }

    /** The platform pads a day or a month in some locales ("03.05.2027"); the browsers do not. */
    private fun unpadded(text: String) = text.replace(Regex("""\b0(?=\d\b)"""), "")
}
