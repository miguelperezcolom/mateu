package io.mateu.ijp.offline

import io.mateu.ijp.ui.ChromeLanguage
import java.util.Locale
import junit.framework.TestCase

class OfflineTextsTest : TestCase() {
    fun testEveryKeyInEveryChromeLanguage() {
        val en = OfflineTexts.ALL.getValue("en").keys
        for (lang in ChromeLanguage.LANGUAGES) {
            val keys = OfflineTexts.ALL[lang]?.keys
            assertEquals("language $lang", en, keys)
            for ((k, v) in OfflineTexts.ALL.getValue(lang)) {
                if (k.endsWith(".one") || k.endsWith(".many")) assertTrue("$lang $k counts", v.contains("{n}"))
                assertTrue("$lang $k is blank", v.isNotBlank())
            }
        }
    }

    fun testCountsAgoAndLanguages() {
        val es = OfflineTexts(Locale.forLanguageTag("es-ES"))
        assertEquals("1 pendiente", es.count("pending", 1))
        assertEquals("3 pendientes", es.count("pending", 3))
        val en = OfflineTexts(Locale.JAPANESE)
        assertEquals("Synced", en["synced"])
        assertEquals("just now", en.ago(1000, 1000))
        assertEquals("2 h ago", en.ago(0, 2 * 3_600_000L))
        assertEquals("This file is too large.", en.localizedRefusal(OfflineFiles.FILE_TOO_LARGE))
    }
}
