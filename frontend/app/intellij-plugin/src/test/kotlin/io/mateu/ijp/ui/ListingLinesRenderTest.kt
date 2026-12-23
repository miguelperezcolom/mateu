package io.mateu.ijp.ui

import io.mateu.ijp.state.AppContext
import java.awt.Point
import javax.swing.JComponent
import javax.swing.JTable

/**
 * Multi-line listing rows (`@Line(n)`) on the desktop: line 1 are the table's columns, the other
 * lines are painted under each row inside the same (taller) row — the cells keep the first line.
 */
class ListingLinesRenderTest : RenderTestCase() {

    private fun crudContext(): AppContext = context().also { it.currentServerSideType = "x.Bookings" }

    private fun table(ctx: AppContext, metadata: String, data: String): JTable {
        val c: JComponent = ComponentRenderer(ctx).render(json("""{"type":"ClientSide","id":"crud1","metadata":$metadata}"""), json("{}"), json(data))
        return all(c).filterIsInstance<JTable>().first()
    }

    private val columns = """{"type":"Crud","columns":[
        {"metadata":{"id":"hotel","label":"Hotel"}},{"metadata":{"id":"holder","label":"Holder"}},
        {"metadata":{"id":"agency","label":"Agency","line":2}},{"metadata":{"id":"iata","label":"IATA","line":2}},
        {"metadata":{"id":"version","label":"Version","line":3}}]}"""

    fun testTheExtraLinesAreNotColumnsAndMakeTheirRowTaller() {
        val t = table(crudContext(), columns, """{"page":{"content":[
            {"hotel":"Mirador Plaza","holder":"Ana","agency":"Viajes Sol","iata":null,"version":4},
            {"hotel":"Mirador Palace","holder":"Luis"}],"totalElements":2}}""")
        assertEquals("only line 1 is a column", listOf("Hotel", "Holder"), (0 until t.columnCount).map { t.getColumnName(it) })
        assertTrue("a row with extra lines is taller", t.getRowHeight(0) > t.rowHeight)
        assertEquals("a row whose extra pairs are all blank keeps its height", t.rowHeight, t.getRowHeight(1))
        // the cells paint in the first line only
        assertTrue(t.getCellRect(0, 0, false).height < t.rowHeight + 1)
        val lines = t as LinesTable
        assertEquals("Agency: Viajes Sol, Version: 4", lines.linesDescription(0))
        assertNull(lines.linesDescription(1))
        // a screen reader hears the lines on the row's first cell
        val first = t.prepareRenderer(t.getCellRenderer(0, 0), 0, 0) as JComponent
        assertEquals("Agency: Viajes Sol, Version: 4", first.accessibleContext.accessibleDescription)
        // the hovered pair's whole text is the tooltip
        t.setSize(800, 400)
        val area = t.getCellRect(0, 0, true)
        val tip = lines.linesToolTipAt(Point(area.x + 12, area.y + t.rowHeight + 4))
        assertNotNull(tip)
        assertTrue(tip!!.contains("Agency: Viajes Sol"))
        assertNull("the first line is not the lines' tooltip", lines.linesToolTipAt(Point(area.x + 12, area.y + 4)))
    }

    fun testWithoutLinesNothingChanges() {
        val t = table(crudContext(), """{"type":"Crud","columns":[{"metadata":{"id":"hotel","label":"Hotel"}},{"metadata":{"id":"holder","label":"Holder","line":1}}]}""",
            """{"page":{"content":[{"hotel":"Mirador Plaza","holder":"Ana"}],"totalElements":1}}""")
        assertEquals(2, t.columnCount)
        assertEquals(t.rowHeight, t.getRowHeight(0))
        assertFalse((t as LinesTable).drawsLines)
    }
}
