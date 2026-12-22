package io.mateu.ijp.ui

/**
 * App-wide density (`AppDto.density` / `AppDto.densityToggle`, back-office wave 1 §1) — held to
 * conformance/client/density.json (DensityConformanceTest), like libs/mateu `density.ts`.
 *
 * The density applied = the user's stored choice when the app offers the switch and the stored
 * value is `compact` or `default`; otherwise the app's (`compact` when it declares it, else
 * `default`). Without the switch a stored choice is ignored. On the desktop the choice lives in the
 * IDE's settings ([UserPrefs], key [PREF_KEY]); `compact` = the existing per-page `@Compact`
 * treatment ([PageLevel.compact]: smaller row heights, tighter gaps) applied to every view. Pure.
 */
object Density {
    const val COMPACT = "compact"
    const val DEFAULT = "default"

    /** The IDE setting holding the user's choice (`compact` | `default`). */
    const val PREF_KEY = "mateu.density"

    private fun known(raw: String?): String? = raw?.trim()?.takeIf { it == COMPACT || it == DEFAULT }

    fun choose(appDensity: String?, densityToggle: Boolean, stored: String?): String {
        if (densityToggle) known(stored)?.let { return it }
        // dense (experimental) is the IDE's compact: the IDE's own compact mode decides the rest
        return if (appDensity?.trim() == COMPACT || appDensity?.trim() == "dense") COMPACT else DEFAULT
    }

    /** The density applied with the user's stored choice read from the IDE's settings. */
    fun applied(appDensity: String?, densityToggle: Boolean): String =
        choose(appDensity, densityToggle, runCatching { UserPrefs.get(PREF_KEY) }.getOrNull())

    /** Stores the user's choice (the "Compact view" switch). */
    fun store(compact: Boolean) = UserPrefs.set(PREF_KEY, if (compact) COMPACT else DEFAULT)
}
