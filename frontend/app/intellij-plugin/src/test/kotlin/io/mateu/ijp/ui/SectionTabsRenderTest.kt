package io.mateu.ijp.ui

import com.intellij.ui.components.JBTabbedPane
import com.intellij.util.ui.UIUtil

/** The parts of a MasterDetailView travel as toolbar buttons and are drawn as tabs under the title. */
class SectionTabsRenderTest : RenderTestCase() {

    private fun page(customer: String, items: String) = """{"type":"Page","title":"Order","toolbar":[
        {"type":"Button","label":"Customer","actionId":"__md_pick:customer","buttonStyle":"$customer"},
        {"type":"Button","label":"Items","actionId":"__md_pick:items","buttonStyle":"$items"},
        {"type":"Button","label":"Print","actionId":"print"}]}"""

    fun testThePartsAreTabsAndChoosingOneRunsItsAction() {
        val view = render(context(), page("primary", "tertiary"))
        val tabs = UIUtil.findComponentsOfType(view, JBTabbedPane::class.java).single()
        assertEquals(listOf("Customer", "Items"), (0 until tabs.tabCount).map { tabs.getTitleAt(it) })
        assertEquals(0, tabs.selectedIndex)
        assertEquals("the page's own actions stay buttons", listOf("Print"), buttons(view).map { it.text })
        tabs.selectedIndex = 1
        awaitRequests(1)
        assertEquals("__md_pick:items", server.actionIds().single())
    }

    fun testNoneIsChosenUntilTheUserPicksOne() {
        val tabs = UIUtil.findComponentsOfType(render(context(), page("tertiary", "tertiary")), JBTabbedPane::class.java).single()
        assertEquals(-1, tabs.selectedIndex)
    }
}
