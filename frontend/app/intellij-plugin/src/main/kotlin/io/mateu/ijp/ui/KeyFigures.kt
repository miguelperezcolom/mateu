package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.node.JsonNodeFactory
import java.util.Locale

/**
 * A page's key figure (`KPIDto`, its texts already interpolated) as the UI's locale writes it. The
 * text carries the plain value, an ISO date or a number with its currency ("1552.0 EUR"), and
 * `dataType` says which. Port of libs/mateu keyFigure.ts over the plugin's own cell formats
 * ([DateValues], [MoneyValues]); same cases (conformance/client/key-figures.json).
 */
object KeyFigures {
    private val MONEY = Regex("""^(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)(?:\s+([A-Z]{3}))?$""")
    private val LOCALE = Regex("""^[a-z]{2,3}(?:[-_][A-Za-z0-9]+)*$""")

    /** The figure as it reads; null when it has no type, or the text is not a value of that type. */
    fun text(text: String, dataType: String, own: String = "", locale: Locale = MoneyValues.uiLocale()): String? = when (dataType) {
        "date", "dateTime" -> DateValues.text(text, locale)
        "time" -> DateValues.timeText(text, locale)
        "money" -> MONEY.matchEntire(text.trim())?.let { m ->
            val amount = JsonNodeFactory.instance.objectNode()
                .put("value", m.groupValues[1].toDouble())
                .put("currency", m.groupValues[2])
                .put("locale", own.takeIf { LOCALE.matches(it) } ?: locale.toLanguageTag())
            MoneyValues.text(amount)
        }
        else -> null
    }
}
