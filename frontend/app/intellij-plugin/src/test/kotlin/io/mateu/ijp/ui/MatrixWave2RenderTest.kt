package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.intellij.openapi.ide.CopyPasteManager
import com.intellij.testFramework.PlatformTestUtil
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import io.mateu.ijp.StubMateuServer
import io.mateu.ijp.state.AppContext
import io.mateu.ijp.state.AppSession
import java.awt.Container
import java.awt.datatransfer.StringSelection
import java.awt.event.ActionEvent
import javax.swing.AbstractButton
import javax.swing.JComponent
import javax.swing.JLabel
import javax.swing.JTable
import javax.swing.JTextField
import javax.swing.JToolBar
import javax.swing.KeyStroke
import javax.swing.border.CompoundBorder
import javax.swing.border.LineBorder

/**
 * MatrixGrid wave 2 on the desktop (design/backoffice-components.md "Drawing contract"): cell
 * marks/icons/tooltips/disabled/past, nested sub-rows, section header text, the JTable's own cell
 * selection with the "Selection" toolbar, batch edits with paste and live tone rules, the row
 * filter, frozen attribute columns, add column and the legend. The shared rules are pinned by
 * MatrixModelConformanceTest; this pins the wiring.
 */
class MatrixWave2RenderTest : BasePlatformTestCase() {

    private val mapper = ObjectMapper()
    private fun json(s: String): JsonNode = mapper.readTree(s)
    private lateinit var server: StubMateuServer

    override fun setUp() {
        super.setUp()
        server = StubMateuServer()
    }

    override fun tearDown() {
        try {
            server.close()
        } finally {
            super.tearDown()
        }
    }

    private fun context(): AppContext {
        val ctx = AppContext(AppSession(server.baseUrl))
        ctx.silentErrors = true
        ctx.contentPane = ctx.newSlot()
        return ctx
    }

    private fun render(ctx: AppContext, metadata: String): JComponent =
        ComponentRenderer(ctx).render(json("""{"type":"ClientSide","id":"strip","metadata":$metadata}"""), json("{}"), json("{}"))

    private fun all(c: Container): Sequence<java.awt.Component> = sequenceOf<java.awt.Component>(c) +
        c.components.asSequence().flatMap { if (it is Container) all(it) else sequenceOf(it) }

    private fun awaitRequests(n: Int) {
        val until = System.currentTimeMillis() + 5_000
        while (server.requests.size < n) {
            PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
            if (System.currentTimeMillis() > until) fail("expected $n requests, got ${server.actionIds()}")
            Thread.sleep(10)
        }
    }

    private fun JComponent.fire(stroke: String) {
        val listener = getActionForKeyStroke(KeyStroke.getKeyStroke(stroke)) ?: error("no $stroke binding")
        listener.actionPerformed(ActionEvent(this, ActionEvent.ACTION_PERFORMED, stroke))
    }

    /** The cells table (3 date columns) and the row header table (label + the Code attribute column). */
    private fun tables(view: JComponent): Pair<JTable, JTable> {
        val tables = all(view).filterIsInstance<JTable>().toList()
        return tables.first { it.columnCount == 3 } to tables.first { it.columnCount == 2 }
    }

    private fun rendered(table: JTable, row: Int, column: Int): JComponent =
        table.prepareRenderer(table.getCellRenderer(row, column), row, column) as JComponent

    private val matrix = """{"type":"MatrixGrid","rowHeaderLabel":"Type","editActionId":"editCell",
        "selection":"range","selectionActionId":"selChanged",
        "selectionActions":[{"actionId":"stopSell","label":"Stop sell","icon":"lock"}],
        "editMode":"batch","toneRules":[{"when":"value < 0","tone":"danger"}],
        "legend":[{"label":"Closed","tone":"danger","kind":"fill"},{"label":"Promo","tone":"success","kind":"mark"}],
        "rowFilter":true,"attributeColumns":[{"id":"code","label":"Code"}],
        "addColumnActionId":"addColumn",
        "columns":[{"id":"d1","label":"Fri 9","past":true},{"id":"d2","label":"Sat 10"},{"id":"d3","label":"Sun 11"}],
        "sections":[{"id":"rooms","title":"Rooms","header":"October","rows":[
          {"id":"dbl","label":"Double","attributes":{"code":"DBL"},"editable":true,"editor":{"type":"integer","min":-5},
           "cells":[{"value":"1"},{"value":"2","mark":"success","icon":"star","tooltip":"Promo"},{"value":"3"}],
           "children":[
             {"id":"dbl-allot","label":"Allotment","editable":true,"editor":{"type":"integer"},
              "cells":[{"value":"4"},{"value":"5"},{"value":"6","disabled":true}]}]},
          {"id":"sgl","label":"Single","attributes":{"code":"SGL"},"editable":true,"editor":{"type":"integer"},
           "cells":[{"value":"7"},{"value":"8"},{"value":"9"}]}]}]}"""

    fun testDrawingContract() {
        val view = render(context(), matrix)
        val (cells, labels) = tables(view)
        // lines: 0 = section, 1 = Double, 2 = Allotment (child), 3 = Single
        assertEquals(4, cells.rowCount)
        assertEquals("the section line carries its free header text", true, labels.getValueAt(0, 0).toString().contains("October"))
        assertEquals("a frozen attribute column", "DBL", labels.getValueAt(1, 1))
        val marked = rendered(cells, 1, 1) as JLabel
        assertTrue("the mark is a ring", (marked.border as? CompoundBorder)?.outsideBorder is LineBorder)
        assertNotNull("the icon is drawn", marked.icon)
        assertEquals("Promo", marked.toolTipText)
        assertEquals("Double, Sat 10: 2, Promo", marked.accessibleContext.accessibleName)
        assertFalse("a past column is never edited", cells.isCellEditable(1, 0))
        assertFalse("a disabled cell is never edited", cells.isCellEditable(2, 2))
        assertEquals("Unavailable", rendered(cells, 2, 2).accessibleContext.accessibleDescription)
        assertTrue(cells.isCellEditable(2, 1))
        assertTrue(all(view).filterIsInstance<JComponent>().any { it.accessibleContext.accessibleName == "Legend" })
        assertTrue(all(view).filterIsInstance<JTextField>().any { it.accessibleContext.accessibleName == "Filter rows" })
    }

    fun testAParentFoldsItsSubRows() {
        val (cells, labels) = tables(render(context(), matrix))
        assertEquals("Double", rendered(labels, 1, 0).accessibleContext.accessibleName)
        assertTrue(rendered(labels, 1, 0).accessibleContext.accessibleDescription.startsWith("Expanded"))
        labels.changeSelection(1, 0, false, false)
        labels.fire("ENTER")
        assertEquals("the child row is folded", 3, cells.rowCount)
        labels.fire("SPACE")
        assertEquals(4, cells.rowCount)
    }

    fun testSelectionWritesTheStateAndRunsItsActions() {
        val ctx = context()
        val view = render(ctx, matrix)
        val (cells, _) = tables(view)
        val bar = all(view).filterIsInstance<JToolBar>().single { it.accessibleContext.accessibleName == "Selection" }
        assertFalse(bar.isVisible)
        cells.changeSelection(1, 1, false, false) // click Double × Sat 10
        cells.changeSelection(3, 2, false, true) // shift+click Single × Sun 11 → rectangle
        awaitRequests(2)
        assertEquals(listOf("selChanged", "selChanged"), server.actionIds())
        val expected = listOf(
            mapOf("rowId" to "dbl", "columnIds" to listOf("d2", "d3")),
            mapOf("rowId" to "dbl-allot", "columnIds" to listOf("d2")), // d3 is disabled there
            mapOf("rowId" to "sgl", "columnIds" to listOf("d2", "d3")),
        )
        assertEquals(expected, ctx.currentComponentState["strip_selection"])
        assertFalse("selection never makes the page dirty", ctx.dirty)
        assertTrue(cells.isCellSelected(1, 2))
        assertFalse(cells.isCellSelected(1, 0))
        assertTrue(bar.isVisible)
        assertTrue(all(bar).filterIsInstance<JLabel>().any { it.text == "5 selected" })
        all(bar).filterIsInstance<AbstractButton>().first { it.text == "Stop sell" }.doClick()
        awaitRequests(3)
        assertEquals("stopSell", server.actionIds().last())
        assertEquals(3, server.requests.last().path("parameters").path("_selection").size())
        all(bar).filterIsInstance<AbstractButton>().first { it.text == "Clear selection" }.doClick()
        assertEquals(emptyList<Any>(), ctx.currentComponentState["strip_selection"])
        assertFalse(bar.isVisible)
    }

    fun testRowRangeSelectsInReadingOrder() {
        val ctx = context()
        val (cells, _) = tables(render(ctx, matrix.replace("\"selection\":\"range\"", "\"selection\":\"rowRange\"")))
        cells.changeSelection(1, 2, false, false)
        cells.changeSelection(3, 1, false, true)
        assertEquals(
            listOf(
                mapOf("rowId" to "dbl", "columnIds" to listOf("d3")),
                mapOf("rowId" to "dbl-allot", "columnIds" to listOf("d2")),
                mapOf("rowId" to "sgl", "columnIds" to listOf("d2")),
            ),
            ctx.currentComponentState["strip_selection"],
        )
    }

    fun testBatchEditsStayInTheStateAndTurnRedLive() {
        val ctx = context()
        val (cells, _) = tables(render(ctx, matrix))
        cells.setValueAt("-2", 3, 1)
        assertEquals(mapOf("sgl" to mapOf("d2" to "-2")), ctx.currentComponentState["strip_edits"])
        assertTrue("nothing is sent before Save", server.requests.isEmpty())
        val edited = rendered(cells, 3, 1)
        assertEquals("Single, Sat 10: -2, changed", edited.accessibleContext.accessibleName)
        assertEquals("the tone rule paints it live", toneBackground("danger"), edited.background)
        // back to the server's value: nothing left to save
        cells.setValueAt("8", 3, 1)
        assertEquals(emptyMap<String, Any>(), ctx.currentComponentState["strip_edits"])
    }

    fun testARefusedValueKeepsTheEditor() {
        val (cells, _) = tables(render(context(), matrix))
        assertTrue(cells.editCellAt(3, 1))
        val field = cells.editorComponent as JTextField
        assertEquals(javax.accessibility.AccessibleRole.SPIN_BOX, field.accessibleContext.accessibleRole)
        field.text = "abc"
        assertFalse(cells.cellEditor.stopCellEditing())
        assertTrue(cells.isEditing)
        assertEquals("Invalid value", field.accessibleContext.accessibleDescription)
        field.text = "12"
        assertTrue(cells.cellEditor.stopCellEditing())
        assertEquals("12", cells.getValueAt(3, 1))
    }

    fun testPasteWritesTsvFromTheSelection() {
        val ctx = context()
        val (cells, _) = tables(render(ctx, matrix))
        cells.changeSelection(2, 1, false, false) // Allotment × Sat 10
        CopyPasteManager.getInstance().setContents(StringSelection("10\t11\n12\t13\n"))
        cells.fire("ctrl V")
        // Allotment × Sun 11 is disabled: skipped; Single gets the second line
        assertEquals(
            mapOf("dbl-allot" to mapOf("d2" to "10"), "sgl" to mapOf("d2" to "12", "d3" to "13")),
            ctx.currentComponentState["strip_edits"],
        )
    }

    fun testTheRowFilterAndAddColumn() {
        val view = render(context(), matrix)
        val (cells, _) = tables(view)
        val filter = all(view).filterIsInstance<JTextField>().first { it.accessibleContext.accessibleName == "Filter rows" }
        filter.text = "sgl"
        assertEquals("the section line and Single", 2, cells.rowCount)
        filter.text = ""
        assertEquals(4, cells.rowCount)
        all(view).filterIsInstance<AbstractButton>().first { it.accessibleContext.accessibleName == "Add column" }.doClick()
        awaitRequests(1)
        assertEquals("addColumn", server.actionIds().single())
    }
}
