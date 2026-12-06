package io.mateu.ijp.ui

import java.awt.Point
import java.awt.Rectangle
import javax.swing.JTable
import javax.swing.JViewport
import javax.swing.SwingUtilities

/**
 * Back to a collection (navigation in depth §5): the listing a record replaced is drawn again with
 * the scroll it had and the row that was opened selected — the visible highlight — and focused, so
 * the keyboard and a screen reader carry on from it ([CollectionMemory.takeReturn], once).
 */
object CollectionReturn {

    /** The view row holding [openedId] among [rowCount] rows ([idAt] reads a VIEW row's id), or -1. */
    fun viewRowOf(rowCount: Int, openedId: String?, idAt: (Int) -> String?): Int {
        if (openedId.isNullOrEmpty()) return -1
        for (i in 0 until rowCount) if (idAt(i) == openedId) return i
        return -1
    }

    /** The scroll to restore, kept inside what the view can scroll to now. */
    fun clampedScroll(scrollY: Int, viewHeight: Int, extentHeight: Int): Int =
        scrollY.coerceIn(0, (viewHeight - extentHeight).coerceAtLeast(0))

    /** Restores [back] on [table] (EDT). [idAtModel] reads a MODEL row's id. */
    fun restore(table: JTable, back: CollectionMemory.Return, idAtModel: (Int) -> String?) {
        val viewport = SwingUtilities.getAncestorOfClass(JViewport::class.java, table) as? JViewport
        if (viewport != null && table.isShowing) {
            val y = clampedScroll(back.scrollY, viewport.view?.height ?: 0, viewport.extentSize.height)
            viewport.viewPosition = Point(viewport.viewPosition.x, y)
        }
        val row = viewRowOf(table.rowCount, back.openedId) { idAtModel(table.convertRowIndexToModel(it)) }
        if (row < 0) return
        table.setRowSelectionInterval(row, row)
        if (table.columnCount > 0) table.columnModel.selectionModel.setLeadSelectionIndex(0)
        // still out of sight after the scroll (the rows moved): bring it in
        val cell: Rectangle = table.getCellRect(row, 0, true)
        if (!table.visibleRect.contains(cell)) table.scrollRectToVisible(cell)
        if (table.isShowing) table.requestFocusInWindow()
    }
}
