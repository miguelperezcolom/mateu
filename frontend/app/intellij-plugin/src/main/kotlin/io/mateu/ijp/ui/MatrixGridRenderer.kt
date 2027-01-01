package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.openapi.ide.CopyPasteManager
import com.intellij.ui.JBColor
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBTextField
import com.intellij.ui.table.JBTable
import com.intellij.util.ui.JBUI
import io.mateu.ijp.state.AppContext
import java.awt.BorderLayout
import java.awt.Color
import java.awt.Component
import java.awt.Cursor
import java.awt.Dimension
import java.awt.EventQueue
import java.awt.FlowLayout
import java.awt.Font
import java.awt.Graphics
import java.awt.datatransfer.DataFlavor
import java.awt.event.KeyEvent
import java.awt.event.MouseAdapter
import java.awt.event.MouseEvent
import javax.accessibility.AccessibleContext
import javax.accessibility.AccessibleRole
import javax.swing.BorderFactory
import javax.swing.BoxLayout
import javax.swing.DefaultCellEditor
import javax.swing.Icon
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JPanel
import javax.swing.JScrollPane
import javax.swing.JTable
import javax.swing.JToolBar
import javax.swing.KeyStroke
import javax.swing.ListSelectionModel
import javax.swing.SwingConstants
import javax.swing.event.DocumentEvent
import javax.swing.event.DocumentListener
import javax.swing.table.AbstractTableModel
import javax.swing.table.DefaultTableCellRenderer

private val CELL_W get() = JBUI.scale(72)
private val LABEL_W get() = JBUI.scale(150)
private val INDENT get() = JBUI.scale(16)
private const val MAX_VISIBLE_W = 900

internal fun toneBackground(tone: String?): Color? = when (tone) {
    "info" -> JBColor(0xE9EFF7, 0x23324A)
    "success" -> JBColor(0xE8F2E9, 0x243B28)
    "warning" -> JBColor(0xF8EFE6, 0x45361F)
    "danger" -> JBColor(0xFCE6EA, 0x4A2328)
    "neutral" -> JBColor(0xF1F1F2, 0x34363A)
    else -> null
}

internal fun toneInk(tone: String?): Color? = when (tone) {
    "info" -> JBColor(0x2763B1, 0x7AA7E8)
    "success" -> JBColor(0x177A23, 0x6CC17A)
    "warning" -> JBColor(0xB85E04, 0xF0B060)
    "danger" -> JBColor(0xC4001F, 0xF08A99)
    "neutral" -> JBColor(0x5E6066, 0xA8ABB0)
    else -> null
}

private val LINK_INK = JBColor(0x2763B1, 0x589DF6)
private val SECTION_BG = JBColor(0xF4F4F5, 0x2B2D30)
/** Sub-rows: a light contrast shade under their parent. */
private val CHILD_BG = JBColor(0xF8F8F9, 0x2E3033)
/** A cell that does not exist (31 Feb) / a day already gone. */
private val DISABLED_BG = JBColor(0xEDEDEE, 0x26282B)
private val PAST_INK = JBColor(0x8C8F94, 0x7A7D82)

/** A tone swatch (legend fill) or ring (legend mark). */
private class ToneSwatch(private val fill: Color?, private val ring: Color?) : Icon {
    override fun getIconWidth() = JBUI.scale(12)
    override fun getIconHeight() = JBUI.scale(12)
    override fun paintIcon(c: Component?, g: Graphics, x: Int, y: Int) {
        val w = iconWidth
        if (fill != null) { g.color = fill; g.fillRect(x, y, w, w) }
        g.color = ring ?: JBColor.border()
        g.drawRect(x, y, w - 1, w - 1)
        if (ring != null) g.drawRect(x + 1, y + 1, w - 3, w - 3)
    }
}

/**
 * The text field a matrix cell is edited with: a SPIN BOX for the screen reader when the cell takes
 * numbers (the contract's `spinbutton`), a text box otherwise.
 */
private class MatrixEditorField : JBTextField() {
    var numeric = false

    override fun getAccessibleContext(): AccessibleContext {
        if (accessibleContext == null) accessibleContext = MatrixFieldAccessible()
        return accessibleContext
    }

    inner class MatrixFieldAccessible : AccessibleJTextField() {
        override fun getAccessibleRole(): AccessibleRole = if (numeric) AccessibleRole.SPIN_BOX else super.getAccessibleRole()
    }
}

/**
 * Matrix grid (wire `MatrixGrid`): a [JBTable] of cells in a [ContentHeightScrollPane] whose ROW HEADER VIEW is
 * a second table with the row labels and the `attributeColumns` (so they stay frozen while scrolling
 * sideways), and whose column header view stacks the spanning group headers over the table header.
 * Flattening, spans, tones and the commit rule live in [MatrixGrids]; selection, editor acceptance,
 * paste, tone rules and the row filter in [MatrixModel] (held to the client corpora).
 *
 * Section and parent-row collapse are client-side: click (or Enter/Space on) the line's label. A
 * `link` cell runs `cellActionId` on single click or Space; a cell of an `editable` row is edited in
 * place (double click / F2 / typing) and commits through `editActionId` — or, in `batch` mode, into
 * the host state `<gridId>_edits` (dirty, saved with the host's Save). Selection (`selection` mode)
 * is the table's own cell gestures — click, Shift+click / drag, Ctrl/⌘+click, Shift+arrows, Space,
 * Ctrl+Space, Escape — kept in the model and written to `<gridId>_selection` WITHOUT marking the page
 * dirty; while something is selected a "Selection" toolbar offers the selection actions.
 */
fun renderMatrixGrid(ctx: AppContext, metadata: JsonNode, gridId: String = ""): JComponent {
    val grid = MatrixGrids.parse(metadata)
    val columns = grid.columns
    val attrColumns = grid.attributeColumns
    val selectionKey = "${gridId.ifBlank { "matrixGrid" }}_selection"
    val editsKey = "${gridId.ifBlank { "matrixGrid" }}_edits"
    val selecting = grid.selection != "none"

    val collapsed = HashSet(MatrixGrids.initialCollapsed(grid))
    val collapsedRows = HashSet(MatrixGrids.initialCollapsedRows(grid))
    var visible: Set<String>? = null
    val overrides = HashMap<String, String>()
    var lines = MatrixGrids.lines(grid, collapsed, collapsedRows, visible)
    var selection = MatrixModel.selectionFromEntries(ctx.currentComponentState[selectionKey])
    var edits: MatrixEdits = editsFromState(ctx.currentComponentState[editsKey])

    fun key(row: MatrixGrids.Row, column: MatrixGrids.Column) = "${row.id}::${column.id}"
    fun original(row: MatrixGrids.Row, c: Int): String = row.cells.getOrNull(c)?.value ?: ""
    fun changed(row: MatrixGrids.Row, c: Int): Boolean = edits[row.id]?.containsKey(columns[c].id) == true
    fun valueOf(row: MatrixGrids.Row, c: Int): String =
        edits[row.id]?.get(columns[c].id) ?: overrides[key(row, columns[c])] ?: original(row, c)
    fun rowLines() = lines.filterIsInstance<MatrixGrids.Line.RowLine>()
    fun shape() = MatrixGrids.shape(grid, rowLines().map { it.row })
    fun entries() = MatrixModel.selectionEntries(shape(), selection)
    fun editableAt(row: MatrixGrids.Row, c: Int) =
        MatrixModel.isEditableCell(listOf(MatrixGrids.editableRow(row)), MatrixGrids.editableColumns(grid), 0, c)
    fun editorAt(row: MatrixGrids.Row, c: Int) =
        MatrixModel.editorOf(MatrixGrids.editableRow(row), MatrixGrids.editableColumns(grid)[c])

    var cellsRef: JTable? = null
    fun publishEdits() {
        ctx.putState(editsKey, edits.mapValues { (_, cols) -> LinkedHashMap(cols) })
    }

    val cellsModel = object : AbstractTableModel() {
        override fun getRowCount() = lines.size
        override fun getColumnCount() = columns.size
        override fun getColumnName(column: Int) = columns[column].label
        override fun getValueAt(rowIndex: Int, columnIndex: Int): Any =
            (lines[rowIndex] as? MatrixGrids.Line.RowLine)?.let { valueOf(it.row, columnIndex) } ?: ""
        override fun isCellEditable(rowIndex: Int, columnIndex: Int) =
            (lines[rowIndex] as? MatrixGrids.Line.RowLine)?.row?.let { editableAt(it, columnIndex) } == true
        override fun setValueAt(aValue: Any?, rowIndex: Int, columnIndex: Int) {
            val row = (lines[rowIndex] as? MatrixGrids.Line.RowLine)?.row ?: return
            if (!editableAt(row, columnIndex)) return
            val accepted = MatrixModel.acceptValue(editorAt(row, columnIndex), aValue?.toString())
            if (!accepted.ok) return
            val column = columns[columnIndex]
            if (grid.batch) {
                val next = MatrixModel.withEdit(edits, row.id, column.id, accepted.value, original(row, columnIndex))
                if (next == edits) return
                edits = next
                publishEdits()
                fireTableCellUpdated(rowIndex, columnIndex)
                return
            }
            val previous = valueOf(row, columnIndex)
            if (!MatrixGrids.shouldCommit(grid, previous, accepted.value)) return
            overrides[key(row, column)] = accepted.value
            fireTableCellUpdated(rowIndex, columnIndex)
            ctx.runAction(grid.editActionId, MatrixGrids.cellParameters(row, column, accepted.value))
        }
    }

    val labelsModel = object : AbstractTableModel() {
        override fun getRowCount() = lines.size
        override fun getColumnCount() = 1 + attrColumns.size
        override fun getColumnName(column: Int) = if (column == 0) grid.rowHeaderLabel else attrColumns[column - 1].label
        override fun getValueAt(rowIndex: Int, columnIndex: Int): Any = when (val l = lines[rowIndex]) {
            is MatrixGrids.Line.SectionLine -> if (columnIndex == 0) {
                "${if (l.collapsed) "▸" else "▾"} ${l.title}" + (if (l.header.isNotBlank()) "   ${l.header}" else "")
            } else ""
            is MatrixGrids.Line.RowLine -> if (columnIndex == 0) {
                if (l.hasChildren) "${if (l.row.id in collapsedRows) "▸" else "▾"} ${l.row.label}" else l.row.label
            } else l.row.attributes[attrColumns[columnIndex - 1].id] ?: ""
        }
    }

    // ── selection ─────────────────────────────────────────────────────────────────────────────
    val countLabel = JBLabel()
    val selectionBar = JToolBar().apply {
        isFloatable = false
        isVisible = false
        layout = FlowLayout(FlowLayout.LEFT, JBUI.scale(6), 0)
        accessibleName("Selection")
    }

    fun updateBar(current: List<MatrixModel.SelectionEntry>) {
        val n = MatrixModel.selectedCount(current)
        countLabel.text = "$n selected"
        selectionBar.isVisible = selecting && n > 0
        selectionBar.revalidate()
        selectionBar.parent?.revalidate()
    }

    fun publishSelection(next: MatrixModel.Selection) {
        val before = entries()
        selection = next
        val after = entries()
        cellsRef?.repaint()
        if (before == after) return
        // A seed, not an edit: the selection never makes the page dirty.
        ctx.currentComponentState[selectionKey] = after.map { it.toMap() }
        updateBar(after)
        cellsRef?.let { announce(it, "${MatrixModel.selectedCount(after)} selected", assertive = false) }
        if (grid.selectionActionId.isNotBlank()) {
            ctx.runAction(grid.selectionActionId, mapOf("_selection" to after.map { it.toMap() }))
        }
    }

    fun refAt(row: Int, column: Int): MatrixModel.CellRef? {
        val line = lines.getOrNull(row) as? MatrixGrids.Line.RowLine ?: return null
        val col = columns.getOrNull(column) ?: return null
        return MatrixModel.CellRef(line.row.id, col.id)
    }

    fun gesture(row: Int, column: Int, toggle: Boolean, extend: Boolean) {
        val ref = refAt(row, column) ?: return
        val sh = shape()
        publishSelection(
            when {
                toggle && !extend -> MatrixModel.selectToggle(sh, grid.selection, selection, ref)
                extend -> MatrixModel.selectExtend(sh, grid.selection, selection, ref)
                else -> MatrixModel.selectClick(sh, grid.selection, selection, ref)
            },
        )
    }

    val cells = object : JBTable(cellsModel) {
        override fun isCellSelected(row: Int, column: Int): Boolean {
            if (!selecting) return super.isCellSelected(row, column)
            val ref = refAt(row, column) ?: return false
            return ref in selection.cells
        }

        override fun changeSelection(rowIndex: Int, columnIndex: Int, toggle: Boolean, extend: Boolean) {
            super.changeSelection(rowIndex, columnIndex, toggle, extend)
            if (!selecting) return
            val event = EventQueue.getCurrentEvent()
            // Arrows (and Enter/Tab after an edit) MOVE; Shift+arrows extend, Ctrl+Space toggles.
            if (event is KeyEvent && !toggle && !extend) return
            // `cell` mode: a drag selects where it started (the corpus' drag rule).
            if (event is MouseEvent && event.id == MouseEvent.MOUSE_DRAGGED && grid.selection == "cell") return
            gesture(rowIndex, columnIndex, toggle, extend)
        }
    }.plainCells()
    cellsRef = cells
    val labels = JBTable(labelsModel).plainCells()

    if (selecting) {
        selectionBar.add(countLabel)
        for (a in grid.selectionActions) {
            selectionBar.add(
                JButton(plain(a.label), wireIcon(a.icon)).apply {
                    accessibleName(a.label)
                    addActionListener { ctx.runAction(a.actionId, mapOf("_selection" to entries().map { it.toMap() })) }
                },
            )
        }
        selectionBar.add(
            JButton("Clear selection").apply {
                accessibleName("Clear selection")
                addActionListener { publishSelection(MatrixModel.EMPTY) }
            },
        )
        updateBar(entries())
    }

    cells.autoResizeMode = JTable.AUTO_RESIZE_OFF
    cells.cellSelectionEnabled = true
    cells.setSelectionMode(ListSelectionModel.SINGLE_SELECTION)
    cells.tableHeader.reorderingAllowed = false
    cells.tableHeader.resizingAllowed = false
    cells.putClientProperty("terminateEditOnFocusLost", true)
    for (i in 0 until cells.columnModel.columnCount) {
        cells.columnModel.getColumn(i).apply { preferredWidth = CELL_W; minWidth = CELL_W; maxWidth = CELL_W }
    }
    cells.accessibleContext.accessibleName = grid.rowHeaderLabel.ifBlank { "Matrix" }

    labels.autoResizeMode = JTable.AUTO_RESIZE_OFF
    labels.tableHeader.reorderingAllowed = false
    labels.tableHeader.resizingAllowed = false
    labels.rowHeight = cells.rowHeight
    labels.setSelectionMode(ListSelectionModel.SINGLE_SELECTION)
    labels.accessibleContext.accessibleName = grid.rowHeaderLabel.ifBlank { "Rows" }
    labels.columnModel.getColumn(0).apply { preferredWidth = LABEL_W; minWidth = LABEL_W }
    for (i in 1 until labels.columnModel.columnCount) {
        labels.columnModel.getColumn(i).apply { preferredWidth = CELL_W; minWidth = CELL_W; maxWidth = CELL_W }
    }
    val labelsWidth = LABEL_W + attrColumns.size * CELL_W

    // ── editor: acceptance per the cell's editor, live tone rules while typing ────────────────
    val field = MatrixEditorField()
    var editing: Pair<MatrixGrids.Row, Int>? = null
    val editor = object : DefaultCellEditor(field) {
        override fun getTableCellEditorComponent(table: JTable, value: Any?, isSelected: Boolean, row: Int, column: Int): Component {
            val c = super.getTableCellEditorComponent(table, value, isSelected, row, column)
            val r = (lines.getOrNull(row) as? MatrixGrids.Line.RowLine)?.row
            editing = r?.let { it to column }
            val type = r?.let { editorAt(it, column)?.type }
            field.numeric = type == "integer" || type == "number"
            field.horizontalAlignment = SwingConstants.RIGHT
            field.putClientProperty("JComponent.outline", null)
            field.getAccessibleContext().accessibleDescription = null
            if (r != null) field.getAccessibleContext().accessibleName = "${r.label}, ${columns[column].label}"
            return c
        }

        override fun stopCellEditing(): Boolean {
            val (r, c) = editing ?: return super.stopCellEditing()
            val accepted = MatrixModel.acceptValue(editorAt(r, c), field.text)
            if (!accepted.ok) {
                // A refused value keeps the editor open, marked invalid.
                field.putClientProperty("JComponent.outline", "error")
                field.getAccessibleContext().accessibleDescription = "Invalid value"
                announce(field, "Invalid value")
                field.repaint()
                return false
            }
            field.text = accepted.value
            return super.stopCellEditing()
        }
    }
    editor.clickCountToStart = 2
    if (grid.toneRules.isNotEmpty()) {
        val baseBg = field.background
        field.document.addDocumentListener(object : DocumentListener {
            fun live() {
                val (r, c) = editing ?: return
                val tone = MatrixGrids.fillTone(grid, r, columns[c], r.cells.getOrNull(c), field.text)
                field.background = toneBackground(tone) ?: baseBg
            }
            override fun insertUpdate(e: DocumentEvent) = live()
            override fun removeUpdate(e: DocumentEvent) = live()
            override fun changedUpdate(e: DocumentEvent) = live()
        })
    }
    cells.setDefaultEditor(Any::class.java, editor)

    cells.setDefaultRenderer(Any::class.java, object : DefaultTableCellRenderer() {
        override fun getTableCellRendererComponent(
            table: JTable, value: Any?, isSelected: Boolean, hasFocus: Boolean, row: Int, column: Int,
        ): Component {
            super.getTableCellRendererComponent(table, plain(value?.toString()), isSelected, hasFocus, row, column)
            horizontalAlignment = SwingConstants.RIGHT
            font = table.font
            icon = null
            toolTipText = null
            val line = lines.getOrNull(row)
            if (line !is MatrixGrids.Line.RowLine) {
                text = ""
                background = SECTION_BG
                getAccessibleContext().accessibleName = (line as? MatrixGrids.Line.SectionLine)?.title ?: ""
                getAccessibleContext().accessibleDescription = null
                return this
            }
            val r = line.row
            val col = columns[column]
            val cell = r.cells.getOrNull(column)
            if (cell?.disabled == true) {
                text = ""
                if (!isSelected) background = DISABLED_BG
                getAccessibleContext().accessibleName = MatrixGrids.cellA11yName(r, col, "")
                getAccessibleContext().accessibleDescription = "Unavailable"
                return this
            }
            val v = value?.toString() ?: ""
            val past = col.past || cell?.past == true
            val isChanged = changed(r, column)
            val fill = MatrixGrids.fillTone(grid, r, col, cell, v)
            val link = MatrixGrids.isActionableLink(grid, cell)
            if (r.emphasis) font = font.deriveFont(Font.BOLD)
            if (isChanged) font = font.deriveFont(font.style or Font.ITALIC)
            if (!isSelected) {
                background = toneBackground(fill) ?: if (line.depth > 0) CHILD_BG else table.background
                foreground = when {
                    past -> PAST_INK
                    link -> LINK_INK
                    fill != null && (cell?.tone != null || grid.toneRules.isNotEmpty()) -> toneInk(fill) ?: table.foreground
                    else -> table.foreground
                }
            }
            // The mark: an inset ring in its tone, OVER the fill (both visible at once).
            toneInk(cell?.mark)?.let { ring ->
                border = BorderFactory.createCompoundBorder(
                    BorderFactory.createLineBorder(ring, JBUI.scale(2)),
                    JBUI.Borders.empty(0, 2),
                )
            }
            val shown = if (isChanged) "$v •" else v
            val glyph = cell?.icon.orEmpty()
            val glyphIcon = if (glyph.isNotBlank()) wireIcon(glyph) else null
            icon = glyphIcon
            val prefix = if (glyph.isNotBlank() && glyphIcon == null) "${WireIcons.bareName(glyph)} " else ""
            text = if (link) "<html><u>${escapeHtml(prefix + shown)}</u></html>" else plain(prefix + shown)
            toolTipText = plainTip(cell?.tooltip?.ifBlank { null })
            getAccessibleContext().accessibleName = MatrixGrids.cellA11yName(r, col, v, cell?.tooltip.orEmpty(), isChanged)
            val editable = editableAt(r, column)
            getAccessibleContext().accessibleDescription = listOfNotNull(
                if (past) "Past" else null,
                when {
                    link && editable -> "Link. Press Space to open, F2 to edit"
                    link -> "Link. Press Space to open"
                    editable -> "Editable. Press F2 to edit"
                    else -> null
                },
            ).joinToString(". ").ifBlank { null }
            return this
        }
    })

    labels.setDefaultRenderer(Any::class.java, object : DefaultTableCellRenderer() {
        override fun getTableCellRendererComponent(
            table: JTable, value: Any?, isSelected: Boolean, hasFocus: Boolean, row: Int, column: Int,
        ): Component {
            super.getTableCellRendererComponent(table, plain(value?.toString()), isSelected, hasFocus, row, column)
            font = table.font
            when (val l = lines.getOrNull(row)) {
                is MatrixGrids.Line.SectionLine -> {
                    font = font.deriveFont(Font.BOLD)
                    if (!isSelected) background = SECTION_BG
                    getAccessibleContext().accessibleName =
                        "${l.title}${if (l.header.isNotBlank()) " ${l.header}" else ""}, ${if (l.collapsed) "collapsed" else "expanded"}"
                    getAccessibleContext().accessibleDescription = "Section. Press Enter or Space to toggle"
                }
                is MatrixGrids.Line.RowLine -> {
                    if (l.row.emphasis) font = font.deriveFont(Font.BOLD)
                    if (!isSelected) background = if (l.depth > 0) CHILD_BG else table.background
                    if (column == 0) border = BorderFactory.createCompoundBorder(border, JBUI.Borders.emptyLeft(l.depth * INDENT))
                    if (column == 0 && l.hasChildren) {
                        val open = l.row.id !in collapsedRows
                        getAccessibleContext().accessibleName = l.row.label
                        getAccessibleContext().accessibleDescription =
                            "${if (open) "Expanded" else "Collapsed"}. Press Enter or Space to toggle its rows"
                    } else {
                        getAccessibleContext().accessibleName = if (column == 0) l.row.label else
                            "${l.row.label}, ${attrColumns[column - 1].label}: ${value ?: ""}"
                        getAccessibleContext().accessibleDescription = null
                    }
                }
                null -> {}
            }
            return this
        }
    })

    // Content-height (see ContentHeightScrollPane): the grid keeps its lines on a long page, and
    // its maximum follows the preferred height so expanding a section after render grows it.
    val scroll = ContentHeightScrollPane(cells)

    fun resize() {
        val h = lines.size * cells.rowHeight
        cells.preferredScrollableViewportSize = Dimension(minOf(columns.size * CELL_W, JBUI.scale(MAX_VISIBLE_W)), h)
        labels.preferredScrollableViewportSize = Dimension(labelsWidth, h)
        scroll.revalidate()
        scroll.repaint()
        scroll.parent?.revalidate()
    }

    fun recompute() {
        if (cells.isEditing) cells.cellEditor.stopCellEditing()
        lines = MatrixGrids.lines(grid, collapsed, collapsedRows, visible)
        cellsModel.fireTableDataChanged()
        labelsModel.fireTableDataChanged()
        resize()
    }

    fun toggle(row: Int) {
        when (val line = lines.getOrNull(row)) {
            is MatrixGrids.Line.SectionLine -> {
                if (!collapsed.remove(line.key)) collapsed.add(line.key)
                recompute()
                val again = lines.indexOfFirst { it is MatrixGrids.Line.SectionLine && it.key == line.key }
                if (again >= 0) {
                    labels.setRowSelectionInterval(again, again)
                    val now = lines[again] as MatrixGrids.Line.SectionLine
                    announce(labels, "${now.title}, ${if (now.collapsed) "collapsed" else "expanded"}")
                }
            }
            is MatrixGrids.Line.RowLine -> {
                if (!line.hasChildren) return
                if (!collapsedRows.remove(line.row.id)) collapsedRows.add(line.row.id)
                recompute()
                val again = lines.indexOfFirst { it is MatrixGrids.Line.RowLine && it.row.id == line.row.id }
                if (again >= 0) {
                    labels.setRowSelectionInterval(again, again)
                    announce(labels, "${line.row.label}, ${if (line.row.id in collapsedRows) "collapsed" else "expanded"}")
                }
            }
            null -> {}
        }
    }

    fun activateLink(row: Int, column: Int): Boolean {
        val line = lines.getOrNull(row) as? MatrixGrids.Line.RowLine ?: return false
        if (column !in columns.indices) return false
        val cell = line.row.cells.getOrNull(column)
        if (!MatrixGrids.isActionableLink(grid, cell)) return false
        ctx.runAction(grid.cellActionId, MatrixGrids.cellParameters(line.row, columns[column], valueOf(line.row, column)))
        return true
    }

    labels.addMouseListener(object : MouseAdapter() {
        override fun mouseClicked(e: MouseEvent) {
            if (labels.columnAtPoint(e.point) == 0) toggle(labels.rowAtPoint(e.point))
        }
    })
    val toggleSelected = { _: java.awt.event.ActionEvent -> toggle(labels.selectedRow) }
    labels.registerKeyboardAction(toggleSelected, KeyStroke.getKeyStroke("ENTER"), JComponent.WHEN_FOCUSED)
    labels.registerKeyboardAction(toggleSelected, KeyStroke.getKeyStroke("SPACE"), JComponent.WHEN_FOCUSED)

    cells.addMouseListener(object : MouseAdapter() {
        override fun mouseClicked(e: MouseEvent) {
            if (e.clickCount != 1 || e.isShiftDown || e.isControlDown || e.isMetaDown) return
            val row = cells.rowAtPoint(e.point)
            if (lines.getOrNull(row) is MatrixGrids.Line.SectionLine) toggle(row)
            else activateLink(row, cells.columnAtPoint(e.point))
        }
    })
    cells.addMouseMotionListener(object : MouseAdapter() {
        override fun mouseMoved(e: MouseEvent) {
            val line = lines.getOrNull(cells.rowAtPoint(e.point)) as? MatrixGrids.Line.RowLine
            val cell = line?.row?.cells?.getOrNull(cells.columnAtPoint(e.point))
            cells.cursor = if (MatrixGrids.isActionableLink(grid, cell)) Cursor.getPredefinedCursor(Cursor.HAND_CURSOR)
            else Cursor.getDefaultCursor()
        }
    })
    // Space: a link opens; otherwise (selection on) the focused cell is selected. Ctrl+Space toggles.
    cells.registerKeyboardAction(
        {
            val row = cells.selectionModel.leadSelectionIndex
            val column = cells.columnModel.selectionModel.leadSelectionIndex
            if (!activateLink(row, column) && selecting) gesture(row, column, toggle = false, extend = false)
        },
        KeyStroke.getKeyStroke("SPACE"),
        JComponent.WHEN_FOCUSED,
    )
    if (selecting) {
        cells.registerKeyboardAction(
            { gesture(cells.selectionModel.leadSelectionIndex, cells.columnModel.selectionModel.leadSelectionIndex, toggle = true, extend = false) },
            KeyStroke.getKeyStroke("ctrl SPACE"),
            JComponent.WHEN_FOCUSED,
        )
        cells.registerKeyboardAction(
            { if (cells.isEditing) cells.cellEditor.cancelCellEditing() else publishSelection(MatrixModel.EMPTY) },
            KeyStroke.getKeyStroke("ESCAPE"),
            JComponent.WHEN_FOCUSED,
        )
    }

    // Paste (batch mode): TSV from the selection's top-left cell, else the focused one.
    if (grid.batch) {
        val paste = { _: java.awt.event.ActionEvent ->
            val text = CopyPasteManager.getInstance().getContents<String>(DataFlavor.stringFlavor)
            val rl = rowLines()
            val focus = refAt(cells.selectionModel.leadSelectionIndex, cells.columnModel.selectionModel.leadSelectionIndex)
            val selected = entries()
            val inside = focus == null || selected.any { it.rowId == focus.rowId && focus.columnId in it.columnIds }
            // the selection's top-left, unless the keyboard has moved to a cell out of it
            val anchor = selected.firstOrNull()?.takeIf { inside }?.let { MatrixModel.CellRef(it.rowId, it.columnIds.first()) } ?: focus
            if (!text.isNullOrEmpty() && anchor != null) {
                if (cells.isEditing) cells.cellEditor.cancelCellEditing()
                val next = MatrixModel.pasteEdits(
                    rl.map { MatrixGrids.editableRow(it.row) }, MatrixGrids.editableColumns(grid), anchor, text, edits,
                ) { r, c -> original(rl[r].row, c) }
                if (next != edits) {
                    edits = next
                    publishEdits()
                    cells.repaint()
                    announce(cells, "Pasted")
                }
            }
        }
        cells.registerKeyboardAction(paste, KeyStroke.getKeyStroke("ctrl V"), JComponent.WHEN_FOCUSED)
        cells.registerKeyboardAction(paste, KeyStroke.getKeyStroke("meta V"), JComponent.WHEN_FOCUSED)
    }

    // Column header: spanning group headers (when any column declares a group) over the table header.
    val groups = MatrixGrids.groupHeaders(columns)
    val groupH = JBUI.scale(24)
    val divider = JBColor.border()
    if (groups.isNotEmpty()) {
        val groupRow = JPanel()
        groupRow.layout = BoxLayout(groupRow, BoxLayout.X_AXIS)
        for (g in groups) {
            val label = JBLabel(plain(g.label), SwingConstants.CENTER).apply {
                font = font.deriveFont(Font.BOLD)
                border = BorderFactory.createMatteBorder(0, 0, 1, 1, divider)
                val d = Dimension(g.span * CELL_W, groupH)
                preferredSize = d; minimumSize = d; maximumSize = d
                accessibleName(g.label.ifBlank { null })
            }
            groupRow.add(label)
        }
        val header = JPanel()
        header.layout = BoxLayout(header, BoxLayout.Y_AXIS)
        groupRow.alignmentX = 0f
        cells.tableHeader.alignmentX = 0f
        header.add(groupRow)
        header.add(cells.tableHeader)
        scroll.setColumnHeaderView(header)

        val corner = JPanel()
        corner.layout = BoxLayout(corner, BoxLayout.Y_AXIS)
        val spacer = JPanel(FlowLayout()).apply {
            val d = Dimension(labelsWidth, groupH)
            preferredSize = d; minimumSize = d; maximumSize = d
            border = BorderFactory.createMatteBorder(0, 0, 1, 1, divider)
        }
        spacer.alignmentX = 0f
        labels.tableHeader.alignmentX = 0f
        corner.add(spacer)
        corner.add(labels.tableHeader)
        scroll.setCorner(JScrollPane.UPPER_LEFT_CORNER, corner)
    } else {
        scroll.setCorner(JScrollPane.UPPER_LEFT_CORNER, labels.tableHeader)
    }
    scroll.setRowHeaderView(labels)
    resize()

    // ── around the grid: row filter + add column above, selection bar, legend below ───────────
    val top = JPanel(FlowLayout(FlowLayout.LEFT, JBUI.scale(6), JBUI.scale(2)))
    if (grid.rowFilter) {
        val filter = JBTextField(16).apply {
            emptyText.text = "Filter rows"
            accessibleName("Filter rows")
            toolTipText = "Filter rows"
        }
        filter.document.addDocumentListener(object : DocumentListener {
            fun changed() {
                val text = filter.text
                visible = if (text.isBlank()) null else MatrixModel.rowsMatchingFilter(MatrixGrids.filterRows(grid), text)
                recompute()
            }
            override fun insertUpdate(e: DocumentEvent) = changed()
            override fun removeUpdate(e: DocumentEvent) = changed()
            override fun changedUpdate(e: DocumentEvent) = changed()
        })
        top.add(filter)
    }
    if (grid.addColumnActionId.isNotBlank()) {
        top.add(
            JButton(plain(grid.addColumnLabel), wireIcon("plus")).apply {
                accessibleName(grid.addColumnLabel)
                addActionListener { ctx.runAction(grid.addColumnActionId, emptyMap()) }
            },
        )
    }
    val legend = if (grid.legend.isEmpty()) null else JPanel(FlowLayout(FlowLayout.LEFT, JBUI.scale(10), JBUI.scale(2))).apply {
        accessibleName("Legend")
        for (item in grid.legend) {
            val icon = if (item.kind == "mark") ToneSwatch(null, toneInk(item.tone)) else ToneSwatch(toneBackground(item.tone), toneInk(item.tone))
            add(JBLabel(plain(item.label), icon, SwingConstants.LEFT).apply { accessibleName(item.label) })
        }
    }

    val hasTop = top.componentCount > 0
    if (!hasTop && !selecting && legend == null) return scroll
    val north = JPanel().apply {
        layout = BoxLayout(this, BoxLayout.Y_AXIS)
        if (hasTop) { top.alignmentX = 0f; add(top) }
        if (selecting) { selectionBar.alignmentX = 0f; add(selectionBar) }
    }
    return object : JPanel(BorderLayout()) {
        override fun getMaximumSize(): Dimension = Dimension(Int.MAX_VALUE, preferredSize.height)
    }.apply {
        isOpaque = false
        add(north, BorderLayout.NORTH)
        add(scroll, BorderLayout.CENTER)
        legend?.let { add(it, BorderLayout.SOUTH) }
    }
}

/** `<gridId>_edits` as the state holds it (maps from the wire, or the ones this grid wrote). */
private fun editsFromState(raw: Any?): MatrixEdits {
    val m = raw as? Map<*, *> ?: return emptyMap()
    val out = LinkedHashMap<String, Map<String, String>>()
    for ((row, cols) in m) {
        val c = (cols as? Map<*, *>)?.entries?.mapNotNull { (k, v) -> if (k is String && v != null) k to v.toString() else null }?.toMap()
        if (row is String && !c.isNullOrEmpty()) out[row] = c
    }
    return out
}

private fun escapeHtml(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
