package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.api.arr
import io.mateu.ijp.api.bool
import io.mateu.ijp.api.text

/**
 * Matrix grids (wire type `MatrixGrid`): rows (metrics, room types…) × columns (dates…), the shape
 * of an availability or forecast grid. Same contract as the web renderers:
 *
 *  - consecutive columns sharing a `group` get ONE spanning header above theirs;
 *  - a section with a non-blank title is a header line (title + its free `header` text) that toggles
 *    its rows (client-side, initial state = `collapsed`); a blank title puts its rows at the top
 *    level, with no header;
 *  - a row with `children` is a parent: its sub-rows are drawn indented and shaded under it and
 *    folded by a toggle on the parent (`collapsed` = starts folded);
 *  - a cell tone wins over its column tone (info, success, warning, danger, neutral); the grid's
 *    `toneRules` win over both (client-evaluated, [MatrixModel.toneByRules]); `mark` is a second,
 *    independent tone drawn as a ring;
 *  - a `link` cell dispatches `cellActionId`, an edited cell of an `editable` row dispatches
 *    `editActionId` — both with `{ _rowId, _columnId, _value }`; an unchanged value dispatches
 *    nothing. In `batch` edit mode the edits stay in the host state `<gridId>_edits` instead.
 *
 * Pure (no Swing) so it is unit-testable; `renderMatrixGrid` (MatrixGridRenderer.kt) draws it.
 * Selection, editor acceptance, paste, tone rules and the row filter live in [MatrixModel].
 */
object MatrixGrids {

    private val TONES = setOf("info", "success", "warning", "danger", "neutral")

    data class Column(
        val id: String,
        val label: String,
        val group: String,
        val tone: String?,
        val past: Boolean = false,
        val editor: MatrixModel.Editor? = null,
    )

    data class Cell(
        val value: String,
        val tone: String?,
        val link: Boolean,
        val mark: String? = null,
        val icon: String = "",
        val tooltip: String = "",
        val disabled: Boolean = false,
        val past: Boolean = false,
    )

    data class Row(
        val id: String,
        val label: String,
        val cells: List<Cell>,
        val editable: Boolean,
        val emphasis: Boolean,
        val children: List<Row> = emptyList(),
        val collapsed: Boolean = false,
        val editor: MatrixModel.Editor? = null,
        val attributes: Map<String, String> = emptyMap(),
    )

    data class Section(val key: String, val title: String, val collapsed: Boolean, val rows: List<Row>, val header: String = "")

    data class SelectionAction(val actionId: String, val label: String, val icon: String)
    data class LegendItem(val label: String, val tone: String?, val kind: String)

    data class Grid(
        val rowHeaderLabel: String,
        val columns: List<Column>,
        val sections: List<Section>,
        val cellActionId: String,
        val editActionId: String,
        val selection: String = "none",
        val selectionActions: List<SelectionAction> = emptyList(),
        val selectionActionId: String = "",
        val batch: Boolean = false,
        val toneRules: List<MatrixModel.ToneRule> = emptyList(),
        val legend: List<LegendItem> = emptyList(),
        val rowFilter: Boolean = false,
        val attributeColumns: List<Column> = emptyList(),
        val addColumnActionId: String = "",
        val addColumnLabel: String = "",
    )

    /** A spanning header: [label] ('' for a run of ungrouped columns) over [span] columns from [start]. */
    data class GroupHeader(val label: String, val start: Int, val span: Int)

    sealed class Line {
        data class SectionLine(val key: String, val title: String, val collapsed: Boolean, val header: String = "") : Line()
        data class RowLine(
            val sectionKey: String,
            val row: Row,
            val depth: Int = 0,
            val parentId: String? = null,
        ) : Line() {
            val hasChildren get() = row.children.isNotEmpty()
        }
    }

    private fun tone(raw: String): String? = raw.trim().lowercase().takeIf { it in TONES }

    private fun number(n: JsonNode?): Double? = n?.takeIf { it.isNumber || (it.isTextual && it.asText().toDoubleOrNull() != null) }?.asDouble()

    fun editor(n: JsonNode?): MatrixModel.Editor? = n?.takeIf { it.isObject }?.let {
        MatrixModel.Editor(it.text("type").ifBlank { null }, number(it.get("min")), number(it.get("max")), number(it.get("step")))
    }

    private fun column(it: JsonNode) = Column(
        it.text("id"), it.text("label"), it.text("group").trim(), tone(it.text("tone")), it.bool("past"), editor(it.get("editor")),
    )

    private fun row(r: JsonNode): Row = Row(
        id = r.text("id"),
        label = r.text("label"),
        cells = r.arr("cells").map { c ->
            Cell(
                value = c.text("value"),
                tone = tone(c.text("tone")),
                link = c.bool("link"),
                mark = tone(c.text("mark")),
                icon = c.text("icon").trim(),
                tooltip = c.text("tooltip").trim(),
                disabled = c.bool("disabled"),
                past = c.bool("past"),
            )
        },
        editable = r.bool("editable"),
        emphasis = r.bool("emphasis"),
        children = r.arr("children").map { row(it) },
        collapsed = r.bool("collapsed"),
        editor = editor(r.get("editor")),
        attributes = r.path("attributes").takeIf { it.isObject }?.fields()?.asSequence()
            ?.filter { !it.value.isNull }?.associate { it.key to it.value.asText() }.orEmpty(),
    )

    fun parse(metadata: JsonNode): Grid = Grid(
        rowHeaderLabel = metadata.text("rowHeaderLabel"),
        columns = metadata.arr("columns").map { column(it) },
        sections = metadata.arr("sections").mapIndexed { i, s ->
            Section(
                key = s.text("id").trim().ifBlank { "#$i" },
                title = s.text("title").trim(),
                collapsed = s.bool("collapsed"),
                rows = s.arr("rows").map { row(it) },
                header = s.text("header").trim(),
            )
        },
        cellActionId = metadata.text("cellActionId").trim(),
        editActionId = metadata.text("editActionId").trim(),
        selection = MatrixModel.mode(metadata.text("selection").trim()),
        selectionActions = metadata.arr("selectionActions").map {
            SelectionAction(it.text("actionId").trim(), it.text("label").ifBlank { it.text("actionId") }, it.text("icon").trim())
        }.filter { it.actionId.isNotBlank() },
        selectionActionId = metadata.text("selectionActionId").trim(),
        batch = metadata.text("editMode").trim().equals("batch", ignoreCase = true),
        toneRules = metadata.arr("toneRules").map { MatrixModel.ToneRule(it.text("when"), it.text("tone").trim().lowercase()) },
        legend = metadata.arr("legend").map {
            LegendItem(it.text("label"), tone(it.text("tone")), if (it.text("kind").trim() == "mark") "mark" else "fill")
        },
        rowFilter = metadata.bool("rowFilter"),
        attributeColumns = metadata.arr("attributeColumns").map { column(it) },
        addColumnActionId = metadata.text("addColumnActionId").trim(),
        addColumnLabel = metadata.text("addColumnLabel").trim().ifBlank { "Add column" },
    )

    /** One header per run of consecutive columns sharing a group; empty when no column has a group. */
    fun groupHeaders(columns: List<Column>): List<GroupHeader> {
        if (columns.none { it.group.isNotBlank() }) return emptyList()
        val out = ArrayList<GroupHeader>()
        columns.forEachIndexed { i, c ->
            val last = out.lastOrNull()
            if (last != null && last.label == c.group) out[out.size - 1] = last.copy(span = last.span + 1)
            else out.add(GroupHeader(c.group, i, 1))
        }
        return out
    }

    /** The tone a cell paints with: its own, else its column's, else null. */
    fun cellTone(cell: Cell?, column: Column?): String? = cell?.tone ?: column?.tone

    /** The fill: the first matching tone rule over the SHOWN value, else [cellTone]. */
    fun fillTone(grid: Grid, row: Row, column: Column, cell: Cell?, shownValue: String?): String? {
        val fallback = cellTone(cell, column) ?: ""
        if (grid.toneRules.isEmpty() || cell?.disabled == true) return fallback.ifBlank { null }
        return MatrixModel.toneByRules(grid.toneRules, shownValue, row.id, column.id, fallback).ifBlank { null }
    }

    /** The keys of the TITLED sections the wire marks collapsed (an untitled section cannot collapse). */
    fun initialCollapsed(grid: Grid): Set<String> =
        grid.sections.filter { it.title.isNotBlank() && it.collapsed }.map { it.key }.toSet()

    /** The parent rows the wire marks collapsed. */
    fun initialCollapsedRows(grid: Grid): Set<String> {
        val out = HashSet<String>()
        fun visit(r: Row) { if (r.children.isNotEmpty() && r.collapsed) out += r.id; r.children.forEach(::visit) }
        grid.sections.forEach { s -> s.rows.forEach(::visit) }
        return out
    }

    /**
     * What to paint, top to bottom, for the given collapse state. [visible] (the row filter) keeps
     * only those row ids; a titled section with no row left is left out while filtering.
     */
    fun lines(grid: Grid, collapsed: Set<String>, collapsedRows: Set<String> = emptySet(), visible: Set<String>? = null): List<Line> {
        val out = ArrayList<Line>()
        for (s in grid.sections) {
            val rows = ArrayList<Line.RowLine>()
            fun add(r: Row, depth: Int, parent: String?) {
                if (visible != null && r.id !in visible) return
                rows += Line.RowLine(s.key, r, depth, parent)
                if (r.id !in collapsedRows) r.children.forEach { add(it, depth + 1, r.id) }
            }
            s.rows.forEach { add(it, 0, null) }
            val titled = s.title.isNotBlank()
            if (visible != null && rows.isEmpty()) continue
            val isCollapsed = titled && s.key in collapsed
            if (titled) out.add(Line.SectionLine(s.key, s.title, isCollapsed, s.header))
            if (!isCollapsed) out.addAll(rows)
        }
        return out
    }

    /** Every row (children included) for the row filter. */
    fun filterRows(grid: Grid): List<MatrixModel.FilterableRow> {
        fun of(r: Row): MatrixModel.FilterableRow = MatrixModel.FilterableRow(r.id, r.label, r.attributes, r.children.map(::of))
        return grid.sections.flatMap { s -> s.rows.map(::of) }
    }

    fun editableRow(row: Row) = MatrixModel.EditableRow(
        row.id, row.editable, row.editor, row.cells.map { MatrixModel.CellFlags(it.disabled, it.past) },
    )

    fun editableColumns(grid: Grid) = grid.columns.map { MatrixModel.EditableColumn(it.id, it.past, it.editor) }

    /**
     * The selection's view of the rows on screen. Disabled cells, and the past ones (a day already
     * gone is shown but never acted on), cannot be selected.
     */
    fun shape(grid: Grid, rows: List<Row>): MatrixModel.Shape {
        val disabled = HashSet<MatrixModel.CellRef>()
        for (r in rows) grid.columns.forEachIndexed { i, c ->
            val cell = r.cells.getOrNull(i)
            if (c.past || cell?.disabled == true || cell?.past == true) disabled += MatrixModel.CellRef(r.id, c.id)
        }
        return MatrixModel.Shape(rows.map { it.id }, grid.columns.map { it.id }, disabled)
    }

    fun cellParameters(row: Row, column: Column, value: String?): Map<String, Any?> =
        linkedMapOf("_rowId" to row.id, "_columnId" to column.id, "_value" to (value ?: ""))

    fun isActionableLink(grid: Grid, cell: Cell?): Boolean = cell?.link == true && !cell.disabled && grid.cellActionId.isNotBlank()

    /** Only dispatch when there is an editActionId and the value really changed. */
    fun shouldCommit(grid: Grid, previous: String?, next: String?): Boolean =
        grid.editActionId.isNotBlank() && (previous ?: "") != (next ?: "")

    /**
     * The screen-reader name of a cell: "Available, Sat 10: 12", plus ", <tooltip>" when it has one
     * and ", changed" when it carries a batch edit.
     */
    fun cellA11yName(row: Row, column: Column, value: String?, tooltip: String = "", changed: Boolean = false): String =
        "${row.label}, ${column.label}: ${value ?: ""}" +
            (if (tooltip.isNotBlank()) ", $tooltip" else "") +
            (if (changed) ", changed" else "")
}
