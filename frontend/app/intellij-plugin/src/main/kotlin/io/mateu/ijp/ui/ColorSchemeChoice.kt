package io.mateu.ijp.ui

/**
 * The colour scheme a page is painted in (corpus conformance/client/color-scheme.json): the user's
 * stored choice > the app's default (`AppDto.defaultColorScheme`) > the device's preference. The
 * desktop only REPORTS it — the IDE's theme is the user's own and Mateu never switches it — so the
 * plugin logs, once per app, when the app's default and the IDE's theme disagree. Pure.
 */
object ColorSchemeChoice {
    data class Choice(val applied: String, val followsDevice: Boolean, val afterToggle: String)

    private fun scheme(raw: String?): String? = raw?.trim()?.lowercase()?.takeIf { it == "light" || it == "dark" }

    /** The app's default scheme ("light" / "dark"), or null for 'system' / absent / anything else. */
    fun appDefault(raw: String?): String? = scheme(raw)

    fun choose(stored: String?, appDefault: String?, deviceDark: Boolean): Choice {
        val s = scheme(stored)
        val d = scheme(appDefault)
        val applied = s ?: d ?: if (deviceDark) "dark" else "light"
        return Choice(applied, s == null && d == null, if (applied == "dark") "light" else "dark")
    }

    private val reported = java.util.Collections.synchronizedSet(HashSet<String>())

    /**
     * Report what the corpus says for an app shown in an IDE whose theme is [ideDark]: the IDE's theme
     * stands for the user's own choice, so the app default never repaints anything here. Logged once
     * per [appKey] when the app asks for another scheme. Returns the choice (for tests).
     */
    fun report(appKey: String, appDefault: String?, ideDark: Boolean): Choice {
        val wanted = scheme(appDefault)
        val choice = choose(if (ideDark) "dark" else "light", wanted, ideDark)
        if (wanted != null && wanted != choice.applied && reported.add(appKey)) {
            com.intellij.openapi.diagnostic.Logger.getInstance(ColorSchemeChoice::class.java)
                .info("[Mateu] $appKey prefers the $wanted colour scheme; the IDE theme (${choice.applied}) is kept — it is the user's choice")
        }
        return choice
    }
}
