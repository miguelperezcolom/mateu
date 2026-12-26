package io.mateu.ijp.ui

import javax.swing.JButton
import javax.swing.JMenu
import javax.swing.JMenuItem
import javax.swing.JPopupMenu

/**
 * Hierarchical actions on Swing (design/backoffice-components.md §B): a group's menu nests submenus,
 * heads its sections and separates them; a disabled item keeps its reason as tooltip and accessible
 * description; `enabledWhen` / `visibleWhen` follow the state and the selection as they change; a
 * `confirm` is asked before anything is sent (headless: never answered yes); a row that does not fit
 * moves what overflows into "More ▾", primaries kept inline.
 */
class HierarchicalActionsRenderTest : RenderTestCase() {

    private val tree = """{"type":"Button","label":"Actions","children":[
        {"type":"Button","label":"Edit","actionId":"edit"},
        {"type":"Button","label":"CSV","actionId":"csv","section":"Export"},
        {"type":"Button","label":"PDF","actionId":"pdf","section":"Export"},
        {"type":"Button","label":"Print","children":[
            {"type":"Button","label":"Invoice","actionId":"printInvoice"},
            {"type":"Button","label":"Labels","children":[
                {"type":"Button","label":"Small","actionId":"small"},
                {"type":"Button","label":"Large","actionId":"large"}]}]},
        {"type":"Button","label":"Invoice","actionId":"invoice","separatorBefore":true,
         "enabledWhen":"state.status == 'OPEN'","disabledReason":"Only open orders can be invoiced"},
        {"type":"Button","label":"Purge","actionId":"purge","visibleWhen":"appState.role === 'admin'"}]}"""

    private fun menuOf(trigger: JButton) = trigger.getClientProperty(BUTTON_GROUP_MENU) as JPopupMenu

    private fun describe(menu: java.awt.Container): List<String> = menu.components.map { c ->
        when {
            c is JPopupMenu.Separator -> "---"
            c is JMenuItem && c.getClientProperty(ActionMenus.HEADING) == true -> "# ${c.text}"
            c is JMenu -> "${c.text} > [${describe(c.popupMenu).joinToString(", ")}]"
            c is JMenuItem -> c.text + if (c.isEnabled) "" else " (disabled)"
            else -> c.javaClass.simpleName
        }
    }

    fun testAGroupsMenuNestsHeadsItsSectionsAndDropsHiddenItems() {
        val ctx = context()
        ctx.currentComponentState["status"] = "CLOSED"
        val trigger = buttons(render(ctx, tree)).single() as JButton
        assertEquals(
            listOf(
                "Edit", "---", "# Export", "CSV", "PDF", "---",
                "Print > [Invoice, Labels > [Small, Large]]", "---", "Invoice (disabled)",
            ),
            describe(menuOf(trigger)),
        )
    }

    fun testADisabledItemCarriesItsReasonAsTooltipAndAccessibleDescription() {
        val ctx = context()
        ctx.currentComponentState["status"] = "CLOSED"
        val menu = menuOf(buttons(render(ctx, tree)).single() as JButton)
        val invoice = menu.components.filterIsInstance<JMenuItem>().last()
        assertFalse(invoice.isEnabled)
        assertEquals("Only open orders can be invoiced", invoice.toolTipText)
        assertEquals("Only open orders can be invoiced", invoice.getAccessibleContext().accessibleDescription)
        assertEquals("Invoice", invoice.getAccessibleContext().accessibleName)
    }

    fun testAButtonFollowsTheStateLiveWithItsReason() {
        val ctx = context()
        ctx.currentComponentState["status"] = "CLOSED"
        val button = buttons(render(ctx, """{"type":"Button","label":"Invoice","actionId":"invoice",
            "enabledWhen":"state.status == 'OPEN'","disabledReason":"Order ${'$'}{state.code} is not open"}""")).single()
        ctx.currentComponentState["code"] = "A-7"
        ctx.refreshLiveActions()
        assertFalse(button.isEnabled)
        assertEquals("Order A-7 is not open", button.toolTipText)
        assertEquals("Order A-7 is not open", button.getAccessibleContext().accessibleDescription)
        ctx.putState("status", "OPEN")
        assertTrue(button.isEnabled)
        assertNull(button.getAccessibleContext().accessibleDescription)
    }

    fun testAListingButtonFollowsItsSelection() {
        val ctx = context()
        val button = buttons(render(ctx, """{"type":"Button","label":"Merge","actionId":"merge",
            "enabledWhen":"selectionCount >= 2","disabledReason":"Select two rows or more"}""")).single()
        assertFalse(button.isEnabled)
        ctx.currentComponentState["crud_selected_items"] = listOf(mapOf("id" to 1), mapOf("id" to 2))
        ctx.refreshLiveActions()
        assertTrue(button.isEnabled)
    }

    fun testVisibleWhenHidesAButton() {
        val ctx = context()
        val button = buttons(render(ctx, """{"type":"Button","label":"Purge","actionId":"purge","visibleWhen":"appState.role === 'admin'"}""")).single()
        assertFalse(button.isVisible)
        ctx.appState["role"] = "admin"
        ctx.refreshLiveActions()
        assertTrue(button.isVisible)
    }

    fun testAConfirmationIsAskedBeforeAnythingIsSent() {
        val ctx = context()
        val button = buttons(render(ctx, """{"type":"Button","label":"Delete","actionId":"delete","confirm":"Delete it?"}""")).single()
        button.doClick()
        // headless: the question is never answered yes, so nothing reaches the server
        Thread.sleep(300)
        com.intellij.testFramework.PlatformTestUtil.dispatchAllInvocationEventsInIdeEventQueue()
        assertTrue(server.actionIds().isEmpty())
        // a button without one runs at once
        buttons(render(ctx, """{"type":"Button","label":"Save","actionId":"save"}""")).single().doClick()
        awaitRequests(1)
        assertEquals("save", server.actionIds().single())
    }

    fun testARowThatDoesNotFitOverflowsIntoMoreKeepingThePrimary() {
        val ctx = context()
        val nodes = listOf("A", "B", "C", "D").map { json("""{"type":"Button","label":"$it","actionId":"${it.lowercase()}"}""") } +
            listOf(json("""{"type":"Button","label":"Go","actionId":"go","buttonStyle":"primary"}"""))
        val bar = ActionBar.of(ctx, nodes)
        // all fit: no "More"
        bar.setSize(2000, 40); bar.doLayout()
        assertEquals(listOf("A", "B", "C", "D", "Go"), buttons(bar).filter { it.isVisible }.map { it.text })
        // room for about three: two inline (the primary first), the rest in "More ▾"
        val each = buttons(bar).first().preferredSize.width
        val more = JButton("More ▾").preferredSize.width
        bar.setSize(each * 2 + more + 3 * JBGap + 4, 40); bar.doLayout()
        val shown = buttons(bar).filter { it.isVisible }.map { it.text }
        assertEquals("More ▾", shown.last())
        assertTrue("the primary stays inline: $shown", "Go" in shown)
        assertEquals("More actions", buttons(bar).first { it.text == "More ▾" }.getAccessibleContext().accessibleName)
    }

    fun testRowActionsUseTheMenuModel() {
        // a row's ColumnActions (row data: methodNameInCrud, section, separatorBefore, children, reason)
        val actions = json("""[
            {"methodNameInCrud":"approve","label":"Approve"},
            {"methodNameInCrud":"reject","label":"Reject","disabled":true,"disabledReason":"Already paid"},
            {"methodNameInCrud":"csv","label":"CSV","section":"Export"},
            {"label":"More","children":[{"methodNameInCrud":"archive","label":"Archive","confirm":"Archive it?"}]}]""")
        val entries = ActionTree.menuEntries(actions.toList(), ActionTree.Scope())
        val menu = JPopupMenu()
        ActionMenus.fill(menu, entries) { }
        assertEquals(listOf("Approve", "Reject (disabled)", "---", "# Export", "CSV", "---", "More > [Archive]"), describe(menu))
        val reject = menu.components.filterIsInstance<JMenuItem>()[1]
        assertEquals("Already paid", reject.getAccessibleContext().accessibleDescription)
        val archive = (entries.last() as ActionTree.MenuEntry.Item).children!!.single() as ActionTree.MenuEntry.Item
        assertEquals("archive", archive.actionId)
        assertEquals("Archive it?", archive.confirm)
    }

    fun testAButtonShownFromZeroIsShownWithANullValue() {
        val button = """{"type":"Button","label":"Discount","actionId":"discount","visibleWhen":"state.discount >= 0"}"""
        fun shown(state: Map<String, Any?>): Boolean {
            val ctx = context()
            ctx.currentComponentState.putAll(state)
            return buttons(render(ctx, button)).any { it.isVisible }
        }
        assertTrue(shown(mapOf("discount" to null)))
        assertFalse(shown(mapOf("discount" to -1)))
        assertFalse(shown(emptyMap()))
    }
}
