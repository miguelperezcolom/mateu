package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.testFramework.PlatformTestUtil
import java.io.File
import javax.accessibility.AccessibleRole
import javax.swing.JComponent
import javax.swing.JLabel
import javax.swing.JTable

/**
 * Backoffice §4 on the desktop, rendered from the Java reference's frozen wire
 * (conformance/cases/dense-header-bulk-bar and bulk-bar-listing): a dense header of property cells
 * (label above value), a grid whose bulk bar appears with the selection and acts on it, and a
 * listing whose selection actions live in that bar instead of its toolbar.
 */
class BulkBarRenderTest : RenderTestCase() {

    private var savedLocale: java.util.Locale? = null

    override fun setUp() {
        super.setUp()
        // the bar's words are the UI's language; these assertions read the English ones
        savedLocale = MoneyValues.appLocale
        MoneyValues.setAppLocale("en")
    }

    override fun tearDown() {
        try {
            MoneyValues.setAppLocale(savedLocale?.toLanguageTag())
        } finally {
            super.tearDown()
        }
    }

    private fun case(name: String): JsonNode {
        val dir = generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
            .map { File(it, "conformance/cases/$name") }.first { it.isDirectory }
        return mapper.readTree(File(dir, "expected.json"))
    }

    private fun show(increment: JsonNode): Pair<io.mateu.ijp.state.AppContext, JComponent> {
        val ctx = context()
        ctx.titleConsumer = {}
        ctx.applyIncrement(increment)
        PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
        return ctx to ctx.contentPane!!
    }

    private fun bar(c: JComponent) = all(c).filterIsInstance<BulkBar>().single()

    fun testTheDenseHeaderIsPropertyCellsWithTheLabelAboveTheValue() {
        val (_, pane) = show(case("dense-header-bulk-bar"))
        val cells = all(pane).filterIsInstance<JComponent>().filter { it.getClientProperty(PROPERTY_CELL) == true }.toList()
        assertEquals(6, cells.size)
        val customer = cells.first { texts(it).firstOrNull() == "Customer" }
        assertEquals(listOf("Customer", "Northwind"), texts(customer))
        // the label names the value for a screen reader; no input chrome
        val value = all(customer).filterIsInstance<JLabel>().last()
        assertEquals("Customer", value.getAccessibleContext().accessibleName)
        assertTrue(all(customer).none { it is javax.swing.text.JTextComponent })
    }

    fun testTheGridsBulkBarFollowsTheSelectionAndActsOnIt() {
        val (ctx, pane) = show(case("dense-header-bulk-bar"))
        val bar = bar(pane)
        assertFalse("hidden while nothing is selected", bar.isVisible)
        assertEquals("Actions on the selected rows", bar.getAccessibleContext().accessibleName)
        assertEquals(AccessibleRole.TOOL_BAR, bar.getAccessibleContext().accessibleRole)
        val table = all(pane).filterIsInstance<JTable>().single()
        assertEquals(javax.swing.ListSelectionModel.MULTIPLE_INTERVAL_SELECTION, table.selectionModel.selectionMode)

        table.setRowSelectionInterval(0, 0)
        table.addRowSelectionInterval(2, 2)
        assertTrue(bar.isVisible)
        assertEquals("2 selected", bar.countLabel.text)
        assertEquals(2, (ctx.currentComponentState["lines_selected_items"] as List<*>).size)
        // §B rules against THIS grid's selection: Split line needs exactly one row
        val buttons = buttons(bar)
        assertTrue(buttons.first { it.text == "Confirm lines" }.isEnabled)
        assertTrue(buttons.any { it.text == "More ▾" })

        button(bar, "Confirm lines").doClick()
        awaitRequests(1)
        val rq = server.requests.last()
        assertEquals("confirmLines", rq.path("actionId").asText())
        assertEquals(listOf("L1", "L3"), rq.path("componentState").path("lines_selected_items").map { it.path("sku").asText() })

        button(bar, "Clear selection").doClick()
        assertEquals(0, table.selectedRowCount)
        assertFalse(bar.isVisible)
        assertTrue((ctx.currentComponentState["lines_selected_items"] as List<*>).isEmpty())
    }

    fun testAListingsSelectionActionsMoveIntoTheBar() {
        val increment = case("bulk-bar-listing")
        val (_, pane) = show(increment)
        val bar = bar(pane)
        assertFalse(bar.isVisible)
        // drawn once: in the bar, neither in the listing's toolbar nor in the page's
        assertEquals(1, buttons(pane).count { it.text == "archive" })
        assertTrue(buttons(bar).any { it.text == "archive" })
    }
}
