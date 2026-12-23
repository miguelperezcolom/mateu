package io.mateu.ijp.ui

/**
 * How a KPI's trend is drawn — the IntelliJ port of libs/mateu's trendLook.ts, held to the same corpus
 * (conformance/client/kpi-trend.json, BackOfficeConformanceTest): an arrow and a colour only for a
 * REAL trend ("▲ of 5" was a count drawn as growth), lowerIsBetter applied. `delta`: the label is a
 * change by definition (a Stat's or a ComparisonCard's delta); a free-text label (MetricCard's
 * trendLabel) must read as one.
 */
internal object TrendLook {

    data class Look(val direction: String, val tone: String)

    private val SIGNED_CHANGE = Regex("^[+\\-\u2212▲▼↑↓]\\s*\\d")
    private val RELATIVE_CHANGE = Regex("\\d\\s*(%|pp\\b|pts?\\b|bps\\b)", RegexOption.IGNORE_CASE)
    private val UP_SIGNS = setOf('+', '▲', '↑')
    private val DOWN_SIGNS = setOf('-', '\u2212', '▼', '↓')

    fun readsAsChange(label: String): Boolean = SIGNED_CHANGE.containsMatchIn(label) || RELATIVE_CHANGE.containsMatchIn(label)

    private fun directionOf(trend: String?, label: String): String {
        val declared = trend?.trim()?.lowercase().orEmpty()
        if (declared == "up" || declared == "down") return declared
        if (declared.isNotEmpty()) return "none"
        val first = label.firstOrNull() ?: return "none"
        if (first in UP_SIGNS && SIGNED_CHANGE.containsMatchIn(label)) return "up"
        if (first in DOWN_SIGNS && SIGNED_CHANGE.containsMatchIn(label)) return "down"
        return "none"
    }

    fun of(trend: String?, label: String?, lowerIsBetter: Boolean, delta: Boolean = false): Look {
        val text = label?.trim().orEmpty()
        var direction = directionOf(trend, text)
        if (direction != "none" && !delta && text.isNotEmpty() && !readsAsChange(text)) direction = "none"
        if (direction == "none") return Look("none", "neutral")
        val good = if (lowerIsBetter) "down" else "up"
        return Look(direction, if (direction == good) "good" else "bad")
    }

    fun arrow(direction: String): String = when (direction) { "up" -> "▲"; "down" -> "▼"; else -> "" }
}
