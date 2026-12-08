package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode

/**
 * Multi-line listing rows (`@Line` on a row field → `GridColumn.line` on the wire) — the desktop's
 * port of libs/mateu `infra/ui/listingLines.ts`, held to the same corpus
 * (conformance/client/listing-lines.json, run by [ListingLinesConformanceTest]).
 *
 * Line 1 is the ordinary columns of the table; the columns of every other line are drawn under each
 * row as secondary «Label: value» pairs. How they are drawn is the same in every renderer: the lines
 * of ONE row are one block (no rule between them, the boundary is between rows, selection tints the
 * whole block); lines 2+ are muted and smaller, starting under the first data column; a pair with a
 * blank value is not drawn and a line left with no pair is not drawn; a long value is cut with an
 * ellipsis and the pair's whole text ([pairTitle]) is its tooltip. Pure: no Swing here.
 */
object ListingLines {

    /** The bit of a column the extra lines read: its id (the row field), label, line and enum labels. */
    data class Column(
        val id: String,
        val label: String,
        val line: Int = 1,
        val valueLabels: Map<String, String> = emptyMap(),
    )

    /** One «Label: value» pair of an extra line; [text] is never blank. */
    data class Pair(val id: String, val label: String, val text: String)

    /** The 1-based line a column is drawn on: its `line` when > 1, else 1. */
    fun lineOf(line: Int?): Int = if (line != null && line > 1) line else 1

    /** True when at least one column is on a line other than the first. */
    fun isMultiLine(lines: List<Int?>): Boolean = lines.any { lineOf(it) > 1 }

    /** The columns of line 1 (wire order) and of each further line (ascending, each in wire order). */
    data class Split<T>(val first: List<T>, val extra: List<List<T>>)

    fun <T> splitLines(columns: List<T>, lineOfColumn: (T) -> Int?): Split<T> {
        val first = ArrayList<T>()
        val byLine = java.util.TreeMap<Int, MutableList<T>>()
        for (c in columns) {
            val line = lineOf(lineOfColumn(c))
            if (line == 1) first += c else byLine.getOrPut(line) { ArrayList() } += c
        }
        return Split(first, byLine.values.map { it.toList() })
    }

    /**
     * The extra lines of ONE row, ready to draw: for each line > 1 (ascending), its pairs in wire
     * order without the blank ones; a line with no pair left is dropped.
     */
    fun rowLines(columns: List<Column>, row: JsonNode?): List<List<Pair>> =
        splitLines(columns) { it.line }.extra
            .map { line ->
                line.mapNotNull { c ->
                    val text = cellText(c, row?.get(c.id))
                    if (text.isEmpty()) null else Pair(c.id, c.label, text)
                }
            }
            .filter { it.isNotEmpty() }

    /** The whole text of a pair («Label: value»): its tooltip, so a cut value can still be read. */
    fun pairTitle(pair: Pair): String = if (pair.label.isNotEmpty()) "${pair.label}: ${pair.text}" else pair.text

    /** The text of a value on an extra line: the column's label for an enum value, else [valueText], trimmed. */
    fun cellText(column: Column?, value: JsonNode?): String {
        val labels = column?.valueLabels.orEmpty()
        if (labels.isNotEmpty() && value != null && !value.isNull && !value.isMissingNode && !value.isContainerNode) {
            val label = labels[scalarText(value)]
            if (label != null && label.isNotBlank()) return label
        }
        return valueText(value).trim()
    }

    /** A value an extra line does not show (0 and false ARE values). */
    fun isBlank(value: JsonNode?): Boolean = valueText(value).isBlank()

    /**
     * The plain text of a value: a status ({type, message}) reads as its message, money
     * ({amount, currency}) as "amount currency", an option-ish object as its label/text/name, a list
     * as its items joined by ", ", true/false as ✓/✗; null is empty.
     */
    fun valueText(value: JsonNode?): String {
        if (value == null || value.isNull || value.isMissingNode) return ""
        if (value.isArray) return value.map { valueText(it) }.filter { it.isNotEmpty() }.joinToString(", ")
        if (value.isObject) {
            if (value.has("message")) return nullableText(value.get("message"))
            if (value.has("amount")) {
                val amount = value.get("amount")
                if (amount == null || amount.isNull) return ""
                val currency = value.get("currency")
                return listOfNotNull(scalarText(amount), currency?.takeUnless { it.isNull }?.let(::scalarText)).joinToString(" ")
            }
            for (key in listOf("label", "text", "name")) if (value.has(key)) return nullableText(value.get(key))
            return ""
        }
        if (value.isBoolean) return if (value.booleanValue()) "✓" else "✗"
        return scalarText(value)
    }

    private fun nullableText(node: JsonNode?): String = if (node == null || node.isNull) "" else scalarText(node)

    /** A scalar as JavaScript's String() writes it (a whole double without ".0"). */
    private fun scalarText(node: JsonNode): String = when {
        node.isFloatingPointNumber -> {
            val d = node.doubleValue()
            if (d.isFinite() && d == Math.rint(d) && Math.abs(d) < 1e15) d.toLong().toString() else node.asText()
        }
        node.isValueNode -> node.asText()
        else -> ""
    }
}
