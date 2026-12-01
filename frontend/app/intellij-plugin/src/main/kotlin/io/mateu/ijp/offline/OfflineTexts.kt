package io.mateu.ijp.offline

import com.fasterxml.jackson.databind.ObjectMapper
import io.mateu.ijp.ui.ChromeLanguage
import java.util.Locale

/**
 * The words of offline operation (offline-sync.md §7) in the six chrome languages
 * ([ChromeLanguage]) — `resources/mateu/offline/texts.json`, libs/mateu's `offlineTexts.ts` (shared by the phone and the web)
 * plus the conflict screen's words of the web's chromeTexts and a few the desktop alone shows. Every
 * key is in every language (OfflineTextsTest).
 */
class OfflineTexts(locale: Locale?) {
    private val table: Map<String, String> = ALL[ChromeLanguage.of(locale)] ?: ALL.getValue("en")

    operator fun get(key: String): String = table[key] ?: ALL.getValue("en")[key] ?: key
    fun text(key: String, arg: String) = get(key).replace("{0}", arg)
    fun count(key: String, n: Int) = get(if (n == 1) "$key.one" else "$key.many").replace("{n}", n.toString())

    /** How long ago [then] was, in words ("3 h ago"). */
    fun ago(then: Long, now: Long = System.currentTimeMillis()): String {
        val minutes = (maxOf(0, now - then) / 60_000).toInt()
        if (minutes < 1) return get("justNow")
        if (minutes < 60) return count("minutesAgo", minutes)
        val hours = minutes / 60
        if (hours < 48) return count("hoursAgo", hours)
        return count("daysAgo", hours / 24)
    }

    /** The engine's own (English) refusals of a file, in the UI's language. */
    fun localizedRefusal(message: String?): String = when (message) {
        OfflineFiles.FILE_TOO_LARGE -> get("fileTooLarge")
        OfflineFiles.FILE_NOT_ACCEPTED -> get("fileNotAccepted")
        OfflineFiles.FILES_NOT_SUPPORTED -> get("filesNotSupported")
        OfflineFiles.FILE_NOT_UPLOADED -> get("fileNotUploaded")
        else -> message.orEmpty()
    }

    companion object {
        @Suppress("UNCHECKED_CAST")
        val ALL: Map<String, Map<String, String>> by lazy {
            val raw = OfflineTexts::class.java.getResourceAsStream("/mateu/offline/texts.json")!!.use {
                ObjectMapper().readValue(it, Map::class.java) as Map<String, Any?>
            }
            raw.filterKeys { it in ChromeLanguage.LANGUAGES }.mapValues { (_, v) -> (v as Map<String, Any?>).mapValues { it.value.toString() } }
        }
    }
}
