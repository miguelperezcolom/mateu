package io.mateu.ijp.ui

import io.mateu.ijp.api.BuildSkew
import io.mateu.ijp.state.NoticeTexts
import junit.framework.TestCase
import java.util.Locale

/** The plugin's own words follow the UI locale's language; one it does not speak is English. */
class ChromeLanguageTest : TestCase() {

    private fun tag(t: String): Locale = Locale.forLanguageTag(t)

    fun testThePrimaryLanguagePicks() {
        assertEquals("es", ChromeLanguage.of(tag("es-ES")))
        assertEquals("fr", ChromeLanguage.of(tag("fr-CA")))
        assertEquals("de", ChromeLanguage.of(tag("de-AT")))
        assertEquals("pt", ChromeLanguage.of(tag("pt-BR")))
        assertEquals("pt", ChromeLanguage.of(tag("pt-PT")))
        assertEquals("it", ChromeLanguage.of(tag("it")))
        assertEquals("en", ChromeLanguage.of(tag("en-GB")))
        assertEquals("en", ChromeLanguage.of(tag("nl-NL")))
        assertEquals("en", ChromeLanguage.of(tag("ja")))
        assertEquals("en", ChromeLanguage.of(null))
    }

    fun testNoticeActionsAndTheSkewNoticeSpeakEveryLanguage() {
        assertEquals("Réessayer", NoticeTexts.retry(tag("fr")))
        assertEquals("Rückgängig", NoticeTexts.undo(tag("de-AT")))
        assertEquals("2 de 7", NoticeTexts.count(2, 7, tag("pt-BR")))
        assertEquals("Notifiche", NoticeTexts.notifications(tag("it")))
        assertEquals("Retry", NoticeTexts.retry(tag("nl")))
        assertEquals("Recharger", BuildSkew.texts(tag("fr")).reload)
        assertEquals("Neu laden", BuildSkew.texts(tag("de-CH")).reload)
        assertEquals("Recarregar", BuildSkew.texts(tag("pt-PT")).reload)
        assertEquals("Ricarica", BuildSkew.texts(tag("it-IT")).reload)
        assertEquals("Reload", BuildSkew.texts(tag("ja")).reload)
        for (lang in ChromeLanguage.LANGUAGES) {
            val l = tag(lang)
            for (word in listOf(NoticeTexts.undo(l), NoticeTexts.cancel(l), NoticeTexts.markAllRead(l), BuildSkew.texts(l).stale)) {
                assertTrue("$lang: blank", word.isNotBlank())
            }
            if (lang != "en") assertFalse("$lang still English", NoticeTexts.markAllRead(l) == "Mark all read")
        }
    }

    fun testTheListingControlsSpeakEveryLanguage() {
        assertEquals(ChromeLanguage.LANGUAGES.toSet(), ListingTexts.TABLE.keys)
        for (lang in ChromeLanguage.LANGUAGES) {
            val t = ListingTexts.of(tag(lang))
            assertTrue("$lang: blank", t.search.isNotBlank() && t.rowsPerPage.isNotBlank())
            if (lang != "en") assertFalse("$lang still English", t.rowsPerPage == "Rows per page")
        }
        assertEquals("Buscar", ListingTexts.of(tag("es-ES")).search)
        assertEquals("Search", ListingTexts.of(tag("ja")).search)
    }

    fun testTheLevelSwitcherSpeaksEveryLanguage() {
        assertEquals(ChromeLanguage.LANGUAGES.toSet(), ChromeLanguage.SWITCHER_TEXTS.keys)
        assertEquals("Switch ACME Corp", ChromeLanguage.switcherTexts(tag("en")).switchLevel("ACME Corp"))
        assertEquals("ACME Corp wechseln", ChromeLanguage.switcherTexts(tag("de-AT")).switchLevel("ACME Corp"))
        assertEquals("Buscar…", ChromeLanguage.switcherTexts(tag("es")).findRecord)
        assertEquals("Récents", ChromeLanguage.switcherTexts(tag("fr")).recentRecords)
        assertEquals("Nenhum resultado", ChromeLanguage.switcherTexts(tag("pt-BR")).noRecordMatches)
        assertEquals("No matches", ChromeLanguage.switcherTexts(tag("ja")).noRecordMatches)
        val en = ChromeLanguage.switcherTexts(tag("en"))
        for (lang in ChromeLanguage.LANGUAGES) {
            val t = ChromeLanguage.switcherTexts(tag(lang))
            assertTrue("$lang: no {label}", t.switchLevel("X").contains("X"))
            for (word in listOf(t.findRecord, t.recentRecords, t.noRecordMatches)) assertTrue("$lang: blank", word.isNotBlank())
            if (lang != "en") assertFalse("$lang still English", t.noRecordMatches == en.noRecordMatches)
        }
    }
}
