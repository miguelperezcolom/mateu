package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.api.text

/**
 * The two listing controls every renderer draws the same way (corpus
 * conformance/client/listing-controls.json, run by ListingControlsConformanceTest):
 * the PAGE SIZE a search asks for and the QUICK FILTERS (`mainFilter` filters, drawn inline above
 * the table and kept out of the "Filter by" panel). Pure: no Swing.
 */
object ListingControls {
    const val FALLBACK = 10
    const val MAX = 500
    val STANDARD_OPTIONS = listOf(10, 20, 50, 100)

    private fun positive(n: Int?): Int? = n?.takeIf { it > 0 }?.coerceAtMost(MAX)

    /** The URL value, only when it is all digits and positive. */
    private fun fromUrl(raw: String?): Int? =
        raw?.trim()?.takeIf { it.isNotEmpty() && it.all(Char::isDigit) }?.toBigInteger()
            ?.let { if (it > MAX.toBigInteger()) MAX else it.toInt() }?.takeIf { it > 0 }

    /** The user's pick > the URL's `size` > the declared default > the served size > [FALLBACK]. */
    fun effectivePageSize(asked: Int? = null, url: String? = null, declared: Int? = null, served: Int? = null): Int =
        positive(asked) ?: fromUrl(url) ?: positive(declared) ?: positive(served) ?: FALLBACK

    /** The listing's default size: the declared one, else [FALLBACK]. */
    fun defaultPageSize(declared: Int?): Int = positive(declared) ?: FALLBACK

    /** The picker's sizes: the standard ones + the declared default + the current size, ascending, none above [MAX]. */
    fun sizeOptions(declared: Int? = null, current: Int? = null): List<Int> =
        (STANDARD_OPTIONS + listOfNotNull(declared, current))
            .filter { it in 1..MAX }
            .distinct()
            .sorted()

    /** What the URL carries for [size]: nothing when it is the listing's default size. */
    fun urlSizeParam(size: Int, declared: Int? = null): String? =
        if (size == defaultPageSize(declared)) null else size.toString()

    /** A quick filter: `mainFilter` true on the filter's wire FormField. */
    fun isQuick(filter: JsonNode): Boolean = filter.path("mainFilter").asBoolean(false)

    fun isRange(filter: JsonNode): Boolean = filter.text("stereotype").let { it == "dateRange" || it == "numberRange" }

    fun idOf(filter: JsonNode): String = filter.text("fieldId", filter.text("id"))

    /** The state keys a filter's value lives under: a range's two ends, else its own id. */
    fun keysOf(filter: JsonNode): List<String> = idOf(filter).let { id -> if (isRange(filter)) listOf("${id}_from", "${id}_to") else listOf(id) }

    data class Split(
        val inline: List<JsonNode>,
        val panel: List<JsonNode>,
        /** The panel filters holding a value — the ones that draw a chip / count on the toggle. */
        val chips: List<String>,
        /** The state keys of the inline filters, in order. */
        val inlineKeys: List<String>,
    )

    private fun hasValue(v: Any?): Boolean = when (v) {
        null -> false
        is String -> v.isNotBlank()
        is Collection<*> -> v.isNotEmpty()
        is JsonNode -> !(v.isNull || v.isMissingNode || (v.isTextual && v.asText().isBlank()) || (v.isArray && v.size() == 0))
        else -> true
    }

    /** Main filters inline (declaration order), the rest in the panel; chips = panel filters with a value. */
    fun split(filters: List<JsonNode>, state: Map<String, Any?>): Split {
        val withId = filters.filter { idOf(it).isNotBlank() }
        val inline = withId.filter(::isQuick)
        val panel = withId.filterNot(::isQuick)
        val chips = panel.filter { f -> keysOf(f).any { hasValue(state[it]) } }.map(::idOf)
        return Split(inline, panel, chips, inline.flatMap(::keysOf))
    }
}

/** The listing controls' own words, in the six chrome languages ([ChromeLanguage]). */
object ListingTexts {
    data class Texts(val search: String, val rowsPerPage: String)

    val TABLE: Map<String, Texts> = mapOf(
        "en" to Texts("Search", "Rows per page"),
        "es" to Texts("Buscar", "Filas por página"),
        "fr" to Texts("Rechercher", "Lignes par page"),
        "de" to Texts("Suchen", "Zeilen pro Seite"),
        "pt" to Texts("Pesquisar", "Linhas por página"),
        "it" to Texts("Cerca", "Righe per pagina"),
    )

    fun of(locale: java.util.Locale? = MoneyValues.uiLocale()): Texts = ChromeLanguage.pick(locale, TABLE)
}
