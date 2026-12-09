package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.ui.table.JBTable
import com.intellij.util.ui.JBUI
import com.intellij.util.ui.UIUtil
import java.awt.FontMetrics
import java.awt.Graphics
import java.awt.Graphics2D
import java.awt.Point
import java.awt.Rectangle
import java.awt.RenderingHints
import javax.swing.JComponent
import javax.swing.event.TableModelEvent
import javax.swing.table.TableCellRenderer
import javax.swing.table.TableModel

/**
 * A listing table whose rows may carry EXTRA lines (`@Line(n)`, n > 1 — see [ListingLines]).
 *
 * The table's columns are line 1 and keep everything a JTable does (renderers, editors, sorting,
 * selection, column chooser). A row with extra lines is taller: its cells render in the TOP part
 * (the cell rect the UI paints them in — [getCellRect] without spacing — stops above the lines) and
 * the lines are painted over the rest of the row, spanning every column, after the table:
 *
 * - one block per row: the block takes the row's own background (selection included) and covers the
 *   vertical grid lines, so there is no rule between a row's own lines; the horizontal grid line
 *   stays at the row's bottom — the boundary between ROWS;
 * - lines 2+ are muted and in the small font, indented under the first data column;
 * - each «Label: value» pair is one line; one that does not fit is cut with an ellipsis (and the
 *   rest of that line is not drawn), the hovered pair's whole text is the tooltip;
 * - a screen reader hears the lines as the description of the row's first cell
 *   ([withLinesDescription]).
 *
 * Without extra-line columns it behaves exactly like a [JBTable].
 */
open class LinesTable(
    model: TableModel,
    lineColumns: List<ListingLines.Column>,
    rowAt: (Int) -> JsonNode?,
) : JBTable(model) {

    // set after JTable's constructor, which already calls the overrides below
    private var ready = false
    private val lineColumns: List<ListingLines.Column> = lineColumns
    private val rowAt: (Int) -> JsonNode? = rowAt
    private val linesCache = java.util.IdentityHashMap<JsonNode, List<List<ListingLines.Pair>>>()

    init { ready = true }

    /** Whether any column is drawn on an extra line. */
    val drawsLines: Boolean get() = ready && lineColumns.any { ListingLines.lineOf(it.line) > 1 }

    private fun linesFont() = JBUI.Fonts.smallFont()
    private fun lineStep(fm: FontMetrics) = fm.height + JBUI.scale(2)
    private fun indent() = JBUI.scale(8)
    private fun bottomPad() = JBUI.scale(6)

    /** The extra lines of the row on screen at [viewRow] (empty for none / a synthetic row). */
    fun linesAt(viewRow: Int): List<List<ListingLines.Pair>> {
        if (!drawsLines || viewRow < 0 || viewRow >= rowCount) return emptyList()
        val node = rowAt(convertRowIndexToModel(viewRow)) ?: return emptyList()
        return linesCache.getOrPut(node) { ListingLines.rowLines(lineColumns, node) }
    }

    /** The height the extra lines add to a row with [count] lines. */
    private fun extraHeight(count: Int): Int =
        if (count == 0) 0 else count * lineStep(getFontMetrics(linesFont())) + bottomPad()

    /** Gives every row the height its extra lines need (call after the rows or the row height change). */
    fun refreshLineHeights() {
        if (!drawsLines) return
        for (r in 0 until rowCount) {
            val h = rowHeight + extraHeight(linesAt(r).size)
            if (getRowHeight(r) != h) setRowHeight(r, h)
        }
    }

    override fun tableChanged(e: TableModelEvent?) {
        if (ready) linesCache.clear()
        super.tableChanged(e)
        // a full data change resets the per-row heights: put the lines' back
        if (ready) refreshLineHeights()
    }

    /** Cells paint (and edit) in the row's first line; the extra lines own the rest of the row. */
    override fun getCellRect(row: Int, column: Int, includeSpacing: Boolean): Rectangle {
        val r = super.getCellRect(row, column, includeSpacing)
        if (!includeSpacing && drawsLines && row in 0 until rowCount) {
            val extra = getRowHeight(row) - rowHeight
            if (extra > 0) r.height = maxOf(0, r.height - extra)
        }
        return r
    }

    /** One pair as laid out on its line: where it starts, and the (possibly cut) value drawn. */
    private class Placed(val pair: ListingLines.Pair, val x: Int, val width: Int, val label: String, val value: String)

    private fun layoutLine(fm: FontMetrics, pairs: List<ListingLines.Pair>, x0: Int, maxX: Int): List<Placed> {
        val out = ArrayList<Placed>()
        val gap = JBUI.scale(16)
        val ellipsis = "…"
        var x = x0
        for (pair in pairs) {
            val label = if (pair.label.isNotEmpty()) "${pair.label}: " else ""
            val labelW = fm.stringWidth(label)
            val valueW = fm.stringWidth(pair.text)
            val avail = maxX - x
            if (labelW + valueW <= avail) {
                out += Placed(pair, x, labelW + valueW, label, pair.text)
                x += labelW + valueW + gap
                continue
            }
            // does not fit: cut it with an ellipsis (when there is room for something) and stop
            if (avail - labelW >= fm.stringWidth(ellipsis) * 2) {
                val cut = fit(fm, pair.text, avail - labelW)
                out += Placed(pair, x, avail, label, cut)
            } else if (out.isEmpty()) {
                out += Placed(pair, x, avail, fit(fm, label + pair.text, avail), "")
            }
            break
        }
        return out
    }

    private fun fit(fm: FontMetrics, text: String, width: Int): String {
        if (fm.stringWidth(text) <= width) return text
        val ellipsis = "…"
        var end = text.length
        while (end > 0 && fm.stringWidth(text.substring(0, end) + ellipsis) > width) end--
        return if (end == 0) ellipsis else text.substring(0, end).trimEnd() + ellipsis
    }

    /** The area of row [viewRow] the extra lines own, in table coordinates. */
    private fun linesArea(viewRow: Int): Rectangle? {
        val extra = getRowHeight(viewRow) - rowHeight
        if (extra <= 0) return null
        val full = super.getCellRect(viewRow, 0, true)
        return Rectangle(0, full.y + rowHeight, width, extra - 1) // the last pixel: the row's grid line
    }

    override fun paintComponent(g: Graphics) {
        super.paintComponent(g)
        if (!drawsLines || rowCount == 0) return
        val clip = g.clipBounds ?: Rectangle(0, 0, width, height)
        val first = rowAtPoint(Point(0, clip.y)).takeIf { it >= 0 } ?: 0
        val last = rowAtPoint(Point(0, clip.y + clip.height)).takeIf { it >= 0 } ?: (rowCount - 1)
        val g2 = g.create() as Graphics2D
        try {
            // the desktop's text antialiasing, like the cells' own labels
            (java.awt.Toolkit.getDefaultToolkit().getDesktopProperty("awt.font.desktophints") as? Map<*, *>)
                ?.let { g2.addRenderingHints(it) }
                ?: g2.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON)
            val font = linesFont()
            g2.font = font
            val fm = g2.getFontMetrics(font)
            val step = lineStep(fm)
            val focused = hasFocus()
            for (row in first..last) {
                val lines = linesAt(row)
                val area = linesArea(row) ?: continue
                if (lines.isEmpty()) continue
                val selected = isRowSelected(row)
                // the block takes the row's own background: selection, or what its first cell paints
                g2.color = if (selected) UIUtil.getTableSelectionBackground(focused) else rowBackground(row)
                g2.fillRect(area.x, area.y, area.width, area.height)
                val ink = if (selected) UIUtil.getTableSelectionForeground(focused) else ToneColors.secondaryText()
                val labelInk = if (selected) ink else UIUtil.getContextHelpForeground()
                val x0 = (if (columnCount > 0) super.getCellRect(row, 0, true).x else 0) + indent()
                var baseline = area.y + fm.ascent
                for (line in lines) {
                    for (p in layoutLine(fm, line, x0, area.x + area.width - indent())) {
                        g2.color = labelInk
                        g2.drawString(p.label, p.x, baseline)
                        g2.color = ink
                        g2.drawString(p.value, p.x + fm.stringWidth(p.label), baseline)
                    }
                    baseline += step
                }
            }
        } finally {
            g2.dispose()
        }
    }

    private fun rowBackground(row: Int): java.awt.Color = runCatching {
        val c = prepareRenderer(getCellRenderer(row, 0), row, 0)
        if (c.isOpaque && c.background != null) c.background else background
    }.getOrNull() ?: background

    /** The whole «Label: value» of the pair under [point], when the point is on a row's extra lines. */
    fun linesToolTipAt(point: Point): String? {
        if (!drawsLines) return null
        val row = rowAtPoint(point)
        if (row < 0) return null
        val area = linesArea(row) ?: return null
        if (!area.contains(point)) return null
        val lines = linesAt(row)
        val fm = getFontMetrics(linesFont())
        val index = (point.y - area.y) / lineStep(fm)
        val line = lines.getOrNull(index) ?: return null
        val x0 = (if (columnCount > 0) super.getCellRect(row, 0, true).x else 0) + indent()
        val hit = layoutLine(fm, line, x0, area.x + area.width - indent()).firstOrNull { point.x >= it.x && point.x < it.x + it.width }
        val text = hit?.let { ListingLines.pairTitle(it.pair) } ?: line.joinToString("\n") { ListingLines.pairTitle(it) }
        return Popovers.tooltipHtml(text)
    }

    /** The extra lines of a row as a screen reader hears them: «Label: value», «Label: value»… */
    fun linesDescription(viewRow: Int): String? =
        linesAt(viewRow).flatten().takeIf { it.isNotEmpty() }?.joinToString(", ") { ListingLines.pairTitle(it) }

    /**
     * The renderer of the FIRST view column, wrapped so its cell describes the row's extra lines to
     * assistive technology (the lines are painted, so nothing else would name them). Other columns
     * — and a table without lines — keep their renderer as it is.
     */
    fun withLinesDescription(renderer: TableCellRenderer, viewColumn: Int): TableCellRenderer {
        if (!drawsLines || viewColumn != 0) return renderer
        return TableCellRenderer { table, value, isSelected, hasFocus, row, column ->
            renderer.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, column).also { c ->
                (c as? JComponent)?.accessibleContext?.accessibleDescription = linesDescription(row)
            }
        }
    }
}
