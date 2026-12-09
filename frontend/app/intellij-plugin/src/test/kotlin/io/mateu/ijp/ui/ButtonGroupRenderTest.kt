package io.mateu.ijp.ui

import javax.swing.JMenuItem
import javax.swing.JPopupMenu

/**
 * A ButtonGroup placed in content reaches the wire as a Button whose `children` are the group's
 * buttons (no action of its own). It used to draw as one button labelled like the group that ran
 * nothing; now it is a trigger opening a menu of its buttons, each running its own action.
 */
class ButtonGroupRenderTest : RenderTestCase() {

    private val group = """{"type":"Button","label":"More","children":[
        {"type":"Button","label":"Export","actionId":"export"},
        {"type":"Button","label":"Archive","actionId":"archive","parameters":{"all":true}}]}"""

    fun testTheGroupIsATriggerWhoseMenuRunsEachButtonsAction() {
        val trigger = buttons(render(context(), group)).single()
        assertEquals("More ▾", trigger.text)
        val menu = trigger.getClientProperty(BUTTON_GROUP_MENU) as JPopupMenu
        val items = menu.components.filterIsInstance<JMenuItem>()
        assertEquals(listOf("Export", "Archive"), items.map { it.text })
        items[1].doClick()
        awaitRequests(1)
        assertEquals("archive", server.actionIds().single())
        assertTrue(lastParameters().path("all").asBoolean())
    }

    fun testAPlainButtonIsNotAGroup() {
        val button = buttons(render(context(), """{"type":"Button","label":"Save","actionId":"save"}""")).single()
        assertEquals("Save", button.text)
        assertNull(button.getClientProperty(BUTTON_GROUP_MENU))
    }

    private val split = """{"type":"Button","label":"Save","actionId":"save","split":true,"children":[
        {"type":"Button","label":"Save as draft","actionId":"saveDraft","parameters":{"draft":true}}]}"""

    fun testASplitButtonRunsItsPrimaryAndItsArrowOpensTheRest() {
        val all = buttons(render(context(), split))
        assertEquals(listOf("Save", "▾"), all.map { it.text })
        val (primary, more) = all
        assertEquals("More actions", more.getAccessibleContext().accessibleName)
        val menu = more.getClientProperty(SPLIT_BUTTON_MENU) as JPopupMenu
        assertEquals(listOf("Save as draft"), menu.components.filterIsInstance<JMenuItem>().map { it.text })
        primary.doClick()
        awaitRequests(1)
        assertEquals("save", server.actionIds().last())
        menu.components.filterIsInstance<JMenuItem>().single().doClick()
        awaitRequests(2)
        assertEquals("saveDraft", server.actionIds().last())
        assertTrue(lastParameters().path("draft").asBoolean())
    }

    fun testANativeToolbarShowsAGroupAndASplitButtonsRestAsMenus() {
        val mapper = com.fasterxml.jackson.databind.ObjectMapper()
        val specs = io.mateu.ijp.state.ToolbarSpecs.of(
            listOf(mapper.readTree(split), mapper.readTree(group))) { emptyMap() }
        // §B: the split's primary, then a "More actions" menu of the rest; the group is one menu
        assertEquals(listOf("Save", "More actions", "More"), specs.map { it.label })
        assertEquals(listOf(false, true, true), specs.map { it.group })
        assertEquals(listOf("saveDraft"), specs[1].node!!.path("children").map { it.path("actionId").asText() })
        assertEquals(listOf("export", "archive"), specs[2].node!!.path("children").map { it.path("actionId").asText() })
    }
}
