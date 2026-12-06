package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import java.util.Locale
import java.util.concurrent.Executor
import javax.accessibility.AccessibleState
import javax.swing.SwingUtilities
import junit.framework.TestCase

/** The desktop's level switcher beyond the shared corpus: recents, the search, the panel and the ▾. */
class LevelSwitcherTest : TestCase() {

    private val texts = ChromeLanguage.switcherTexts(Locale.ENGLISH)
    private val direct = Executor { it.run() }

    private val trail = LevelSwitcher.levelsOf(ObjectMapper().readTree("""
        [{"route":"/customers","kind":"collection"},
         {"route":"/customers/acme","kind":"record","label":"ACME Corp"},
         {"route":"/customers/acme/orders","kind":"collection"},
         {"route":"/customers/acme/orders/1234","kind":"record","siblings":[{"route":"/customers/acme/orders/1233","label":"#1233"}]}]
    """.trimIndent()))

    fun testTheTrailKeepsTheServersSiblings() {
        assertEquals(listOf(LevelSwitcher.Named("/customers/acme/orders/1233", "#1233")), trail[3].siblings)
        assertEquals(listOf(1, 3), LevelSwitcher.switchableLevels(trail))
    }

    fun testAShownRecordIsARecentOfItsLevel() {
        val recents = LevelSwitcher.Recents(maxLevels = 2)
        recents.noteShown(trail.take(2), "ACME Corp page")
        recents.noteShown(trail.take(3), "Orders") // last level is a collection: nothing
        assertEquals(listOf(LevelSwitcher.Named("/customers/acme", "ACME Corp")), recents.of("/customers"))
        recents.noteShown(listOf(trail[0], LevelSwitcher.Level("/customers/globex", kind = "record")), "Globex Inc")
        assertEquals(listOf("Globex Inc", "ACME Corp"), recents.of("/customers").map { it.label })
        recents.note("/a", "/a/1", null)
        recents.note("/b", "/b/1", null) // a third level key: the least recent goes
        assertTrue(recents.of("/customers").isEmpty())
        assertEquals(1, recents.of("/b").size)
    }

    // (lambdas built outside test methods: JUnit 3 would take `testX$lambda$1` for a test)
    private val ignore: (LevelSwitcher.Entry) -> Unit = {}
    private val failing: (String) -> Sideways.FetchedPage? = { error("down") }
    private fun answering(asked: MutableList<String>): (String) -> Sideways.FetchedPage? = { q ->
        asked += q
        Sideways.FetchedPage(listOf("hooli"), labels = listOf("Hooli"))
    }

    private val noop = Runnable {}
    private fun flushEdt() = SwingUtilities.invokeAndWait(noop)

    private fun source(search: ((String) -> Sideways.FetchedPage?)? = null) = LevelSwitcherUi.Source(
        current = "/customers/acme",
        declared = null,
        remembered = LevelSwitcher.siblingsOf(listOf("acme", "globex"), null, listOf("ACME Corp", "Globex Inc"), "/customers/acme"),
        recents = listOf(LevelSwitcher.Named("/customers/initech", "Initech")),
        search = search,
    )

    fun testThePanelFiltersAtOnceAndStartsOnTheRecordOnScreen() {
        val panel = LevelSwitcherUi.SwitcherPanel(texts, source(), direct, ignore)
        assertEquals(3, panel.model.size())
        assertTrue(panel.list.selectedValue.current)
        panel.searchField.text = "glob"
        assertEquals(listOf("Globex Inc"), (0 until panel.model.size()).map { panel.model[it].text })
        panel.searchField.text = "zzz"
        assertEquals(0, panel.model.size())
        assertEquals("No matches", panel.list.emptyText.text)
        assertEquals("Find…", panel.searchField.emptyText.text)
    }

    fun testTheCollectionsAnswerBecomesTheSiblings() {
        val asked = ArrayList<String>()
        val panel = LevelSwitcherUi.SwitcherPanel(texts, source(answering(asked)), direct, ignore)
        panel.searchField.text = " hoo "
        panel.askTheCollection()
        flushEdt()
        assertEquals(listOf("hoo"), asked)
        // the answer is not filtered again (its text need not contain the query); recents still are
        assertEquals(listOf("/customers/hooli"), (0 until panel.model.size()).map { panel.model[it].route })
        panel.dispose()
    }

    fun testAFailedSearchKeepsTheLocalFilter() {
        val panel = LevelSwitcherUi.SwitcherPanel(texts, source(failing), direct, ignore)
        panel.searchField.text = "acme"
        panel.askTheCollection()
        flushEdt()
        assertEquals(listOf("ACME Corp"), (0 until panel.model.size()).map { panel.model[it].text })
    }

    fun testOnlyARecordOfTheCollectionIsLinkedToIt() {
        val s = LevelSwitcherUi.Source("/r/2", listOf(LevelSwitcher.Named("r/1", "One")),
            LevelSwitcher.siblingsOf(listOf("3"), null, null, "/r/2"), listOf(LevelSwitcher.Named("/r/9")), null)
        val byRoute = s.entries(null).associateBy { it.route }
        assertFalse(s.fromCollection(byRoute.getValue("/r/1")))
        assertTrue(s.fromCollection(byRoute.getValue("/r/3")))
        assertFalse(s.fromCollection(byRoute.getValue("/r/9")))
        assertTrue(s.hasChoices())
        // a cold deep link: nothing remembered, nothing to search → no ▾
        assertFalse(LevelSwitcherUi.Source("/r/2", null, emptyList(), emptyList(), null).hasChoices())
        assertTrue(LevelSwitcherUi.Source("/r/2", null, emptyList(), emptyList(), failing).hasChoices())
    }

    fun testTheButtonSaysItExpands() {
        val b = LevelSwitcherUi.SwitchButton().accessibleName(texts.switchLevel("ACME Corp"))
        assertEquals("Switch ACME Corp", b.getAccessibleContext().accessibleName)
        assertTrue(b.getAccessibleContext().accessibleStateSet.contains(AccessibleState.COLLAPSED))
        b.expanded = true
        assertTrue(b.getAccessibleContext().accessibleStateSet.contains(AccessibleState.EXPANDED))
        assertEquals("Recent: Initech", LevelSwitcherUi.accessibleNameOf(LevelSwitcher.Entry("/c/i", "Initech", false, true), true, texts))
    }
}
