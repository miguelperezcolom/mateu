package io.mateu.ijp.ui

import io.mateu.ijp.state.Expressions

/**
 * The pure model of a MatrixGrid's selection and batch editing (wave 2: month × day strip, matrix
 * editor, spreadsheet grid) — the Kotlin port of libs/mateu `matrixModel.ts` (the reference), held
 * to the same corpora: conformance/client/matrix-selection.json and matrix-editing.json
 * (MatrixModelConformanceTest).
 *
 * Selection is a set of cells plus an anchor:
 * - `none` selects nothing;
 * - `cell` — a click selects one cell, Ctrl/⌘+click (and Shift+click) toggles one more;
 * - `range` — Shift+click (or a drag) selects the RECTANGLE between the anchor and the cell;
 * - `rowRange` — Shift+click (or a drag) selects in READING ORDER from the anchor to the cell,
 *   wrapping across rows (a date range on a month × day strip).
 * A disabled cell (31 February) is never selected and a click on it changes nothing.
 */
/** `<gridId>_edits`: rowId → columnId → value, as typed. */
typealias MatrixEdits = Map<String, Map<String, String>>

object MatrixModel {

    data class CellRef(val rowId: String, val columnId: String)

    /** What travels as `<gridId>_selection`: rows in display order, columns in column order. */
    data class SelectionEntry(val rowId: String, val columnIds: List<String>) {
        fun toMap(): Map<String, Any?> = linkedMapOf("rowId" to rowId, "columnIds" to columnIds)
    }

    data class Selection(val cells: Set<CellRef> = emptySet(), val anchor: CellRef? = null)

    /** The grid as the selection sees it: the rows ON SCREEN in order, the columns, the disabled cells. */
    data class Shape(val rows: List<String>, val columns: List<String>, val disabled: Set<CellRef> = emptySet())

    val EMPTY = Selection()

    fun mode(raw: String?): String = when (raw) {
        "cell", "range", "rowRange" -> raw
        else -> "none"
    }

    private fun selectable(shape: Shape, cell: CellRef) =
        cell.rowId in shape.rows && cell.columnId in shape.columns && cell !in shape.disabled

    /** A plain click: the cell alone (its anchor). */
    fun selectClick(shape: Shape, mode: String?, state: Selection, cell: CellRef): Selection {
        if (mode(mode) == "none") return EMPTY
        if (!selectable(shape, cell)) return state
        return Selection(setOf(cell), cell)
    }

    /** Ctrl/⌘+click: toggles the cell, which becomes the anchor. */
    fun selectToggle(shape: Shape, mode: String?, state: Selection, cell: CellRef): Selection {
        if (mode(mode) == "none") return EMPTY
        if (!selectable(shape, cell)) return state
        val cells = LinkedHashSet(state.cells)
        if (!cells.remove(cell)) cells.add(cell)
        return Selection(cells, cell)
    }

    /** The cells between two, as a rectangle (`range`) or in reading order (`rowRange`). */
    fun cellsBetween(shape: Shape, mode: String, a: CellRef, b: CellRef): List<CellRef> {
        val r1 = shape.rows.indexOf(a.rowId)
        val r2 = shape.rows.indexOf(b.rowId)
        val c1 = shape.columns.indexOf(a.columnId)
        val c2 = shape.columns.indexOf(b.columnId)
        if (r1 < 0 || r2 < 0 || c1 < 0 || c2 < 0) return emptyList()
        val out = ArrayList<CellRef>()
        if (mode == "range") {
            for (r in minOf(r1, r2)..maxOf(r1, r2)) for (c in minOf(c1, c2)..maxOf(c1, c2)) out += CellRef(shape.rows[r], shape.columns[c])
            return out
        }
        val width = shape.columns.size
        val p1 = r1 * width + c1
        val p2 = r2 * width + c2
        for (p in minOf(p1, p2)..maxOf(p1, p2)) out += CellRef(shape.rows[p / width], shape.columns[p % width])
        return out
    }

    /** Shift+click: from the anchor to the cell (a range mode), else a toggle. The anchor stays. */
    fun selectExtend(shape: Shape, mode: String?, state: Selection, cell: CellRef): Selection {
        val m = mode(mode)
        if (m == "none") return EMPTY
        if (m == "cell") return selectToggle(shape, m, state, cell)
        val anchor = state.anchor ?: return selectClick(shape, m, state, cell)
        if (cell.rowId !in shape.rows || cell.columnId !in shape.columns) return state
        return Selection(cellsBetween(shape, m, anchor, cell).filter { selectable(shape, it) }.toSet(), anchor)
    }

    /** A drag from one cell to another: a click on the first, extended to the second. */
    fun selectDrag(shape: Shape, mode: String?, state: Selection, from: CellRef, to: CellRef): Selection {
        val m = mode(mode)
        if (m == "cell") return selectClick(shape, m, state, from)
        return selectExtend(shape, m, selectClick(shape, m, state, from), to)
    }

    /** The selection as it travels: rows in display order, columns in column order, empty rows left out. */
    fun selectionEntries(shape: Shape, state: Selection): List<SelectionEntry> = shape.rows.mapNotNull { rowId ->
        val cols = shape.columns.filter { CellRef(rowId, it).let { c -> c in state.cells && c !in shape.disabled } }
        if (cols.isEmpty()) null else SelectionEntry(rowId, cols)
    }

    /** A selection read back from `<gridId>_selection` (a reload keeps it). */
    fun selectionFromEntries(entries: Any?): Selection {
        val cells = LinkedHashSet<CellRef>()
        (entries as? List<*>)?.forEach { e ->
            val m = e as? Map<*, *> ?: return@forEach
            val rowId = m["rowId"] as? String ?: return@forEach
            (m["columnIds"] as? List<*>)?.forEach { c -> if (c is String) cells += CellRef(rowId, c) }
        }
        return Selection(cells)
    }

    fun selectedCount(entries: List<SelectionEntry>): Int = entries.sumOf { it.columnIds.size }

    // ── editing ────────────────────────────────────────────────────────────────────────────────

    data class Editor(val type: String? = null, val min: Double? = null, val max: Double? = null, val step: Double? = null)

    data class Accepted(val ok: Boolean, val value: String)

    private val INTEGER = Regex("^-?\\d+$")
    private val NUMBER = Regex("^-?(\\d+(\\.\\d*)?|\\.\\d+)$")

    /** `12,5` is 12.5. Exactly three digits after the comma may be thousands: not guessed. */
    private val DECIMAL_COMMA = Regex("^(-?\\d*),(\\d{1,2}|\\d{4,})$")

    /**
     * Whether a typed value is accepted by the cell's editor, and the value it stores (trimmed).
     * Blank clears the cell. `integer` takes whole numbers, `number` decimals with a dot; `min`/`max`
     * bound both. Anything else (`text`, no editor) takes the text as typed.
     */
    fun acceptValue(editor: Editor?, raw: String?): Accepted {
        val typed = (raw ?: "").trim()
        if (typed.isEmpty()) return Accepted(true, typed)
        val type = editor?.type ?: "text"
        if (type != "integer" && type != "number") return Accepted(true, typed)
        val value = if (type == "number") DECIMAL_COMMA.replace(typed, "$1.$2") else typed
        if (!(if (type == "integer") INTEGER else NUMBER).matches(value)) return Accepted(false, value)
        val n = value.toDouble()
        if (editor?.min != null && n < editor.min) return Accepted(false, value)
        if (editor?.max != null && n > editor.max) return Accepted(false, value)
        return Accepted(true, value)
    }

    data class CellFlags(val disabled: Boolean = false, val past: Boolean = false)
    data class EditableRow(val id: String, val editable: Boolean, val editor: Editor?, val cells: List<CellFlags?>)
    data class EditableColumn(val id: String, val past: Boolean = false, val editor: Editor? = null)

    /** The editor of a cell: its column's, else its row's. */
    fun editorOf(row: EditableRow, column: EditableColumn): Editor? = column.editor ?: row.editor

    /** A cell can be edited when its row is editable and neither it nor its column is disabled or past. */
    fun isEditableCell(rows: List<EditableRow>, columns: List<EditableColumn>, rowIndex: Int, columnIndex: Int): Boolean {
        val row = rows.getOrNull(rowIndex) ?: return false
        val column = columns.getOrNull(columnIndex) ?: return false
        if (!row.editable || column.past) return false
        val cell = row.cells.getOrNull(columnIndex)
        return cell?.disabled != true && cell?.past != true
    }

    /** Records one edit; an edit back to the server's value removes it (nothing left to save). */
    fun withEdit(edits: MatrixEdits, rowId: String, columnId: String, value: String, original: String?): MatrixEdits {
        val next = LinkedHashMap<String, Map<String, String>>(edits)
        val row = LinkedHashMap(edits[rowId] ?: emptyMap())
        if (value == (original ?: "")) row.remove(columnId) else row[columnId] = value
        if (row.isEmpty()) next.remove(rowId) else next[rowId] = row
        return next
    }

    /** Tab-separated text (a spreadsheet's clipboard) as rows of cells; a trailing line break is not a row. */
    fun parseTsv(text: String?): List<List<String>> {
        val lines = (text ?: "").split(Regex("\r?\n")).toMutableList()
        if (lines.isNotEmpty() && lines.last() == "") lines.removeAt(lines.size - 1)
        return lines.map { it.split('\t') }
    }

    /** Where a paste starts: the selection's top-left, unless the keyboard has moved to a cell out of it. */
    fun pasteAnchor(selected: List<SelectionEntry>, focus: CellRef?): CellRef? {
        val first = selected.firstOrNull()
        val inside = focus == null || selected.any { it.rowId == focus.rowId && focus.columnId in it.columnIds }
        return if (first != null && inside) CellRef(first.rowId, first.columnIds.first()) else focus
    }

    /**
     * Pastes clipboard text with its top-left at [anchor], over the rows ON SCREEN (in order). A target
     * outside the grid, not editable, or whose value the editor refuses is skipped — its position
     * still counts, so the rest lands where the clipboard put it.
     */
    fun pasteEdits(
        rows: List<EditableRow>,
        columns: List<EditableColumn>,
        anchor: CellRef,
        text: String?,
        edits: MatrixEdits,
        originalOf: (Int, Int) -> String = { _, _ -> "" },
    ): MatrixEdits {
        val r0 = rows.indexOfFirst { it.id == anchor.rowId }
        val c0 = columns.indexOfFirst { it.id == anchor.columnId }
        if (r0 < 0 || c0 < 0) return edits
        var next = edits
        parseTsv(text).forEachIndexed { i, line ->
            line.forEachIndexed { j, raw ->
                val r = r0 + i
                val c = c0 + j
                if (r >= rows.size || c >= columns.size || !isEditableCell(rows, columns, r, c)) return@forEachIndexed
                val accepted = acceptValue(editorOf(rows[r], columns[c]), raw)
                if (!accepted.ok) return@forEachIndexed
                next = withEdit(next, rows[r].id, columns[c].id, accepted.value, originalOf(r, c))
            }
        }
        return next
    }

    // ── tone rules ─────────────────────────────────────────────────────────────────────────────

    data class ToneRule(val whenExpr: String, val tone: String)

    /** A cell's value as a tone rule sees it: a number when it reads as one, else the text. */
    fun ruleValueOf(value: String?): Any {
        val v = (value ?: "").trim()
        return if (NUMBER.matches(v)) v.toDouble() else v
    }

    /**
     * The tone the FIRST matching rule gives (`value`, `row`, `column` in scope), else the fallback —
     * evaluated live, so an edit that turns a number negative turns it red before anything is saved.
     * A rule that fails to evaluate does not match.
     */
    fun toneByRules(rules: List<ToneRule>?, value: String?, rowId: String, columnId: String, fallback: String = ""): String {
        for (rule in rules.orEmpty()) {
            if (rule.whenExpr.isBlank()) continue
            val matched = try {
                Expressions.truthy(Expressions.evaluate(rule.whenExpr, mapOf("value" to ruleValueOf(value), "row" to rowId, "column" to columnId)))
            } catch (_: Exception) {
                false
            }
            if (matched) return rule.tone
        }
        return fallback
    }

    // ── row filter ─────────────────────────────────────────────────────────────────────────────

    data class FilterableRow(val id: String, val label: String?, val attributes: Map<String, String?>, val children: List<FilterableRow>)

    /**
     * The rows a filter text keeps: those whose label or any attribute contains it (case-insensitive),
     * with their ancestors (to show where they are) and all their descendants. Blank text keeps all.
     */
    fun rowsMatchingFilter(rows: List<FilterableRow>, text: String?): Set<String> {
        val needle = (text ?: "").trim().lowercase()
        val out = LinkedHashSet<String>()
        fun addAll(row: FilterableRow) { out += row.id; row.children.forEach(::addAll) }
        fun visit(row: FilterableRow): Boolean {
            val own = needle.isEmpty() || (listOf(row.label) + row.attributes.values).any { (it ?: "").lowercase().contains(needle) }
            if (own) { addAll(row); return true }
            var any = false
            for (child in row.children) if (visit(child)) any = true
            if (any) out += row.id
            return any
        }
        rows.forEach { visit(it) }
        return out
    }
}
