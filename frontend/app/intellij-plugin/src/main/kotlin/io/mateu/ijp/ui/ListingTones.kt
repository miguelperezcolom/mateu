package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.state.Expressions
import java.util.Locale

/**
 * Listing cells by value and by rule (back-office wave 1 §2) — the desktop's port of libs/mateu
 * `toneRules.ts`, held to conformance/client/tone-rules.json (ListingTonesConformanceTest).
 *
 * - cell tone: the first `column.toneWhen` rule whose expression holds for the row (evaluated by
 *   [Expressions] with the row in scope as `row`; a failing expression does not hold), else the
 *   column's `tones[key]`, else none;
 * - row tone: the first `listing.rowToneWhen` rule that holds, else `rowStatusField` read as a tone;
 * - cell icon: `column.icons[key]` → icon, tone, label (entry label > `valueLabels[key]` > the key).
 *
 * Tones normalise to success | warning | danger | info | neutral (`error` → danger). Pure.
 */
object ListingTones {

    data class CellIcon(val icon: String, val tone: String?, val label: String)

    private val TONES = setOf("success", "warning", "danger", "info", "neutral")

    /** A tone name as one of the five tones, or null. */
    fun tone(raw: String?): String? {
        val t = raw?.trim()?.lowercase() ?: return null
        val n = if (t == "error") "danger" else t
        return n.takeIf { it in TONES }
    }

    /** The key of a value (null/missing/container → none; true/false; numbers as JS writes them). */
    fun keyOf(value: JsonNode?): String? {
        if (value == null || value.isNull || value.isMissingNode || value.isContainerNode) return null
        if (value.isBoolean) return if (value.booleanValue()) "true" else "false"
        if (value.isNumber) return numberText(value)
        return value.asText()
    }

    private fun numberText(node: JsonNode): String {
        val d = node.doubleValue()
        return if (d.isFinite() && d == Math.rint(d) && Math.abs(d) < 1e15) d.toLong().toString()
        else if (node.isFloatingPointNumber) d.toString() else node.asText()
    }

    /** Whether a rule's expression holds for [row] (an expression that fails does not hold). */
    fun holds(expression: String?, row: JsonNode?): Boolean {
        if (expression.isNullOrBlank()) return false
        return try {
            Expressions.truthy(unwrap(Expressions.evaluate(expression, mapOf("row" to row))))
        } catch (e: Exception) {
            false
        }
    }

    private fun unwrap(v: Any?): Any? = when (v) {
        is JsonNode -> when {
            v.isMissingNode || v.isNull -> null
            v.isBoolean -> v.booleanValue()
            v.isNumber -> v.doubleValue()
            v.isTextual -> v.asText()
            else -> v
        }
        else -> v
    }

    /** The tone of the first rule of [rules] (a `[{expression, tone}]` array) that holds, or null. */
    fun firstRuleTone(rules: JsonNode?, row: JsonNode?): String? {
        if (rules == null || !rules.isArray) return null
        for (rule in rules) {
            if (holds(rule.path("expression").asText(""), row)) return tone(rule.path("tone").asText(""))
        }
        return null
    }

    /** The tone of a cell: its column's rules, else its value's declared tone, else null. */
    fun cellTone(column: JsonNode, id: String, row: JsonNode?): String? {
        if (column.path("toneWhen").let { it.isArray && it.size() > 0 }) {
            val rules = column.path("toneWhen")
            for (rule in rules) {
                if (holds(rule.path("expression").asText(""), row)) return tone(rule.path("tone").asText(""))
            }
        }
        val key = keyOf(row?.get(id)) ?: return null
        val tones = column.path("tones")
        if (!tones.isObject) return null
        return tone(tones.path(key).takeIf { it.isTextual }?.asText())
    }

    /** The tone of a row: the listing's row rules, else its `rowStatusField` read as a tone. */
    fun rowTone(listing: JsonNode, row: JsonNode?): String? {
        val rules = listing.path("rowToneWhen")
        if (rules.isArray) for (rule in rules) {
            if (holds(rule.path("expression").asText(""), row)) return tone(rule.path("tone").asText(""))
        }
        val field = listing.path("rowStatusField").asText("")
        if (field.isBlank()) return null
        val value = row?.get(field) ?: return null
        return when {
            value.isObject -> tone(value.path("type").asText(""))
            value.isTextual -> tone(value.asText())
            else -> null
        }
    }

    /** The icon a cell shows for its value, or null (the cell is drawn as before). */
    fun cellIcon(column: JsonNode, id: String, row: JsonNode?): CellIcon? {
        val key = keyOf(row?.get(id)) ?: return null
        val icons = column.path("icons")
        if (!icons.isObject) return null
        val entry = icons.get(key) ?: return null
        val icon = entry.path("icon").asText("")
        if (icon.isBlank()) return null
        val label = entry.path("label").takeIf { it.isTextual && it.asText().isNotBlank() }?.asText()
            ?: column.path("valueLabels").path(key).takeIf { it.isTextual && it.asText().isNotBlank() }?.asText()
            ?: key
        return CellIcon(icon, tone(entry.path("tone").takeIf { it.isTextual }?.asText()), label)
    }
}

/**
 * Parent-span grouping (`Crud.groupDisplay: "span"`) — held to conformance/client/group-span.json
 * (GroupSpanConformanceTest). A row starts a group when it is the first row or its group key differs
 * from the previous row's; on the other rows the `groupColumns` cells are drawn blank. Pure.
 */
object GroupSpan {
    data class Mark(val start: Boolean, val blank: List<String>)

    /** Whether a listing groups by spanning its parent columns. */
    fun isSpan(listing: JsonNode): Boolean = listing.path("groupDisplay").asText("") == "span"

    /** The parent columns of a span listing. */
    fun columnsOf(listing: JsonNode): List<String> =
        listing.path("groupColumns").takeIf { it.isArray }?.map { it.asText("") }?.filter { it.isNotBlank() } ?: emptyList()

    private fun keyText(value: JsonNode?): String = ListingTones.keyOf(value) ?: ""

    fun marks(groupBy: String, groupColumns: List<String>, rows: List<JsonNode>): List<Mark> {
        var previous: String? = null
        return rows.mapIndexed { i, row ->
            val key = keyText(row.get(groupBy))
            val start = i == 0 || key != previous
            previous = key
            Mark(start, if (start) emptyList() else groupColumns)
        }
    }
}

/**
 * The summary band of a listing (back-office wave 1 §3): the search answer's `summary.lines`, each
 * its (emphasised) label then its values as «Label value» joined by " · ". Money with the app's money
 * format ([MoneyValues.numberText]), an integer without decimals, a number in the ordinary number
 * format; a value the answer leaves out reads "—". Pure.
 */
object SummaryBand {
    data class Line(val label: String?, val text: String)

    fun lines(summary: JsonNode?, locale: Locale = MoneyValues.uiLocale()): List<Line> {
        val lines = summary?.path("lines") ?: return emptyList()
        if (!lines.isArray) return emptyList()
        return lines.mapNotNull { line ->
            val values = line.path("values").takeIf { it.isArray }?.map { v ->
                val label = v.path("label").asText("")
                val text = valueText(v.get("value"), v.path("dataType").asText(""), locale)
                if (label.isBlank()) text else "$label $text"
            } ?: emptyList()
            val label = line.path("label").takeIf { it.isTextual && it.asText().isNotBlank() }?.asText()
            if (values.isEmpty() && label == null) null else Line(label, values.joinToString(" · "))
        }
    }

    fun valueText(value: JsonNode?, dataType: String, locale: Locale = MoneyValues.uiLocale()): String {
        if (value == null || value.isNull || value.isMissingNode || !(value.isNumber || value.isTextual)) return "—"
        val n = value.asText().trim().toDoubleOrNull() ?: return value.asText()
        return when (dataType) {
            "money" -> MoneyValues.numberText(n, locale)
            "integer" -> java.text.NumberFormat.getIntegerInstance(locale).format(Math.round(n))
            else -> formatNumberCell(value.asText(), money = false, locale = locale)
        }
    }

    /** The whole band as one text (a screen reader's description; tests). */
    fun text(lines: List<Line>): String = lines.joinToString("\n") { l -> listOfNotNull(l.label, l.text.ifBlank { null }).joinToString("  ") }
}
