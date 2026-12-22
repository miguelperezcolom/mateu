package io.mateu.ijp.ui

/** The tone of a key figure or a tab (`KPI.tone`, `Tab.tone`); null for none or an unknown one. */
internal fun headerTone(tone: String?): ToneColors.Tone? =
    when (tone) {
        "info", "success", "warning", "danger" -> ToneColors.toneOf(tone)
        else -> null
    }

/**
 * What a tab's badge says: in warning and danger a warning sign goes before the count, or stands
 * alone, so the tone is never told by colour only (conformance/client/tab-badge.json).
 */
internal fun tabBadgeText(badge: String?, tone: String?): String {
    val sign = if (tone == "warning" || tone == "danger") "⚠" else ""
    return listOf(sign, badge.orEmpty()).filter { it.isNotEmpty() }.joinToString(" ")
}
