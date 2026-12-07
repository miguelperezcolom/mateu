package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import io.mateu.ijp.state.AppContext
import io.mateu.ijp.state.AppSession
import java.awt.Container
import javax.swing.JComponent
import javax.swing.JTabbedPane
import javax.swing.JTextField

/** Deep nesting (design/backoffice-components.md §A) through the real dispatcher. */
class DeepNestingRenderTest : BasePlatformTestCase() {

    private val mapper = ObjectMapper()

    private fun ctx(route: String) = AppContext(AppSession("http://127.0.0.1:9")).apply {
        silentErrors = true
        contentPane = newSlot()
        currentRoute = route
    }

    private fun render(ctx: AppContext, json: String): JComponent {
        val empty = mapper.createObjectNode()
        return ComponentRenderer(ctx).render(mapper.readTree(json), empty, empty)
    }

    private fun all(c: Container): Sequence<java.awt.Component> = sequenceOf<java.awt.Component>(c) +
        c.components.asSequence().flatMap { if (it is Container) all(it) else sequenceOf(it) }

    private fun tab(label: String, key: String?, vararg children: String) =
        """{"type":"ClientSide","metadata":{"type":"Tab","label":"$label"${key?.let { ",\"routeKey\":\"$it\"" } ?: ""}},
            "children":[${children.joinToString(",")}]}"""

    private fun strip(id: String, vararg tabs: String) =
        """{"type":"ClientSide","id":"$id","metadata":{"type":"TabLayout"},"children":[${tabs.joinToString(",")}]}"""

    private val text = """{"type":"ClientSide","metadata":{"type":"Text","text":"x"}}"""

    private val hotel = strip(
        "outer",
        tab("General", "general", text),
        tab("Conditions", "conditions", strip("inner", tab("Prices", "prices", text), tab("Offers", "offers", text))),
    )

    private fun strips(page: JComponent) = all(page).filterIsInstance<JTabbedPane>().toList()

    fun testADeepLinkOpensEveryStripOnThePath() {
        val page = render(ctx("/hotels/42/conditions/offers"), hotel)
        val (outer, inner) = strips(page)
        assertEquals("Conditions", outer.getTitleAt(outer.selectedIndex))
        assertEquals("Offers", inner.getTitleAt(inner.selectedIndex))
    }

    fun testAnInnerKeyWithoutItsOuterKeyOpensNothing() {
        val page = render(ctx("/hotels/42/offers"), hotel)
        val (outer, inner) = strips(page)
        assertEquals(0, outer.selectedIndex)
        assertEquals(0, inner.selectedIndex)
    }

    fun testSelectingAnInnerKeyedTabMakesTheFullPathTheRoute() {
        val c = ctx("/hotels/42")
        val page = render(c, hotel)
        val (outer, inner) = strips(page)
        outer.selectedIndex = 1
        assertEquals("/hotels/42/conditions", c.currentRoute)
        inner.selectedIndex = 1
        assertEquals("/hotels/42/conditions/offers", c.currentRoute)
        outer.selectedIndex = 0
        assertEquals("/hotels/42/general", c.currentRoute)
    }

    fun testAMountRelativeRouteKeepsItsSpelling() {
        val c = ctx("hotels/42")
        val (outer) = strips(render(c, hotel))
        outer.selectedIndex = 1
        assertEquals("hotels/42/conditions", c.currentRoute)
    }

    fun testAFieldInAFoldedFoldoutPanelIsLocatedAndUnfolded() {
        val field = """{"type":"ClientSide","metadata":{"type":"FormField","fieldId":"rate","label":"Rate","dataType":"string"}}"""
        val page = render(
            ctx("/hotels/42"),
            """{"type":"ClientSide","metadata":{"type":"FoldoutLayout","panels":[{"title":"Prices","open":false}]},
                "children":[{"type":"ClientSide","slot":"overview","metadata":{"type":"Text","text":"o"}},
                  {"type":"ClientSide","slot":"panel-0","metadata":{"type":"VerticalLayout"},"children":[$field]}]}""",
        )
        assertTrue(all(page).none { it is JComponent && it.getClientProperty("mateu.fieldId") == "rate" })
        val found = RevealInvalid.locate(page) { it.getClientProperty("mateu.fieldId") == "rate" }
        assertNotNull(found)
        assertTrue(all(page).any { it === found })
        assertTrue(all(found!!).any { it is JTextField } || found is JTextField)
    }
}
