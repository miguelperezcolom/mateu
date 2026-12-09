package io.mateu.ijp.ui

import java.util.Locale

/**
 * The language of the plugin's OWN words (task and notice actions, the inbox, ETAs, the version-skew
 * notice) — the web's chromeTexts rule: the locale's language when the plugin speaks it (`pt-BR` and
 * `pt-PT` → `pt`, `de-AT` → `de`), English for any other. The locale is [MoneyValues.uiLocale]: the
 * app's (`AppDto.locale`), else the IDE's.
 */
object ChromeLanguage {
    val LANGUAGES = listOf("en", "es", "fr", "de", "pt", "it")

    fun of(locale: Locale?): String {
        val language = locale?.language?.lowercase().orEmpty()
        return if (language in LANGUAGES) language else "en"
    }

    /** The word of [locale]'s language from a table keyed by language ("en" must be there). */
    fun <T> pick(locale: Locale?, table: Map<String, T>): T = table[of(locale)] ?: table.getValue("en")

    /** The level switcher's words (navigation in depth §7) — the web's chromeTexts keys. */
    data class SwitcherTexts(
        /** `switchLevel`: the ▾ button's name, `{label}` = the crumb's text. */
        private val switchLevel: String,
        /** `findRecord`: the search box's name and placeholder. */
        val findRecord: String,
        /** `recentRecords`: the heading above the recent records. */
        val recentRecords: String,
        /** `noRecordMatches`: the list when nothing matches. */
        val noRecordMatches: String,
    ) {
        fun switchLevel(label: String): String = switchLevel.replace("{label}", label)
    }

    val SWITCHER_TEXTS: Map<String, SwitcherTexts> = mapOf(
        "en" to SwitcherTexts("Switch {label}", "Find…", "Recent", "No matches"),
        "es" to SwitcherTexts("Cambiar {label}", "Buscar…", "Recientes", "Sin coincidencias"),
        "fr" to SwitcherTexts("Changer {label}", "Rechercher…", "Récents", "Aucun résultat"),
        "de" to SwitcherTexts("{label} wechseln", "Suchen…", "Zuletzt besucht", "Keine Treffer"),
        "pt" to SwitcherTexts("Trocar {label}", "Procurar…", "Recentes", "Nenhum resultado"),
        "it" to SwitcherTexts("Cambia {label}", "Cerca…", "Recenti", "Nessun risultato"),
    )

    fun switcherTexts(locale: Locale?): SwitcherTexts = pick(locale, SWITCHER_TEXTS)

    /** The bulk bar's words (backoffice §4) — the web's chromeTexts keys. */
    data class BulkBarTexts(
        /** `bulkSelected`: the count, `{count}` = the selected rows. */
        private val selected: String,
        /** `bulkClearSelection`: the button that empties the selection. */
        val clearSelection: String,
        /** `bulkBarName`: the bar's accessible name. */
        val barName: String,
    ) {
        fun selected(count: Int): String = selected.replace("{count}", count.toString())
    }

    val BULK_BAR_TEXTS: Map<String, BulkBarTexts> = mapOf(
        "en" to BulkBarTexts("{count} selected", "Clear selection", "Actions on the selected rows"),
        "es" to BulkBarTexts("{count} seleccionados", "Quitar selección", "Acciones sobre las filas seleccionadas"),
        "fr" to BulkBarTexts("{count} sélectionnés", "Effacer la sélection", "Actions sur les lignes sélectionnées"),
        "de" to BulkBarTexts("{count} ausgewählt", "Auswahl aufheben", "Aktionen für die ausgewählten Zeilen"),
        "pt" to BulkBarTexts("{count} selecionados", "Limpar seleção", "Ações nas linhas selecionadas"),
        "it" to BulkBarTexts("{count} selezionati", "Cancella selezione", "Azioni sulle righe selezionate"),
    )

    fun bulkBarTexts(locale: Locale?): BulkBarTexts = pick(locale, BULK_BAR_TEXTS)
    /** Back-office wave 1: the density switch (`compactView`) and a listing's summary band (`listingSummary`). */
    data class BackOfficeTexts(val compactView: String, val summary: String)

    val BACK_OFFICE_TEXTS: Map<String, BackOfficeTexts> = mapOf(
        "en" to BackOfficeTexts("Compact view", "Summary"),
        "es" to BackOfficeTexts("Vista compacta", "Resumen"),
        "fr" to BackOfficeTexts("Vue compacte", "Récapitulatif"),
        "de" to BackOfficeTexts("Kompakte Ansicht", "Zusammenfassung"),
        "pt" to BackOfficeTexts("Vista compacta", "Resumo"),
        "it" to BackOfficeTexts("Vista compatta", "Riepilogo"),
    )

    fun backOfficeTexts(locale: Locale? = MoneyValues.uiLocale()): BackOfficeTexts = pick(locale, BACK_OFFICE_TEXTS)
}
