package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import junit.framework.TestCase
import java.util.Locale

/** The bulk bar's pure rules (backoffice §4): which actions go into it, the page toolbar, its words. */
class BulkBarTest : TestCase() {

    private val mapper = ObjectMapper()
    private fun json(s: String) = mapper.readTree(s)

    private val archive = """{"type":"Button","actionId":"archive","rowsSelectedRequired":true}"""
    private val merge = """{"type":"Button","actionId":"merge","enabledWhen":"selectionCount == 2"}"""
    private val create = """{"type":"Button","actionId":"new"}"""
    private val group = """{"type":"Button","label":"More","children":[{"type":"Button","actionId":"tag","rowsSelectedRequired":true}]}"""

    fun testOnlyTheActionsThatNeedASelectionMoveIntoTheBar() {
        val toolbar = listOf(archive, merge, create, group).map(::json)
        val (bar, rest) = BulkBars.splitToolbar(toolbar, bulkBar = true)
        assertEquals(listOf("archive", "merge", "More"), bar.map { it.path("actionId").asText().ifBlank { it.path("label").asText() } })
        assertEquals(listOf("new"), rest.map { it.path("actionId").asText() })
    }

    fun testWithoutBulkBarTheToolbarStaysWhole() {
        val toolbar = listOf(archive, create).map(::json)
        val (bar, rest) = BulkBars.splitToolbar(toolbar, bulkBar = false)
        assertTrue(bar.isEmpty())
        assertEquals(2, rest.size)
    }

    fun testAGridFieldsBulkActions() {
        assertEquals(1, BulkBars.actionsOf(json("""{"fieldId":"lines","bulkActions":[$archive]}""")).size)
        assertTrue(BulkBars.actionsOf(json("""{"fieldId":"lines"}""")).isEmpty())
    }

    fun testThePageToolbarLeavesOutWhatAListingsBulkBarDraws() {
        val crud = json("""{"type":"ClientSide","children":[{"type":"ClientSide","metadata":{"type":"Crud","bulkBar":true,"toolbar":[$archive,$create]}}]}""")
        val ids = BulkBars.bulkActionIdsBelow(listOf(crud))
        assertEquals(setOf("archive"), ids)
        val page = json("""{"type":"Page","title":"Books","toolbar":[$archive,$create]}""")
        val kept = BulkBars.withoutToolbarActions(page, ids)
        assertEquals(listOf("new"), kept.path("toolbar").map { it.path("actionId").asText() })
        assertEquals(2, page.path("toolbar").size())
        // a listing that does not ask for a bar takes nothing away
        val plain = json("""{"type":"ClientSide","metadata":{"type":"Crud","toolbar":[$archive]}}""")
        assertTrue(BulkBars.bulkActionIdsBelow(listOf(plain)).isEmpty())
        assertSame(page, BulkBars.withoutToolbarActions(page, emptySet()))
    }

    fun testTheBarSpeaksEveryLanguage() {
        assertEquals(ChromeLanguage.LANGUAGES.toSet(), ChromeLanguage.BULK_BAR_TEXTS.keys)
        val en = ChromeLanguage.bulkBarTexts(Locale.ENGLISH)
        assertEquals("2 selected", en.selected(2))
        assertEquals("Clear selection", en.clearSelection)
        assertEquals("Actions on the selected rows", en.barName)
        for (lang in ChromeLanguage.LANGUAGES) {
            val t = ChromeLanguage.bulkBarTexts(Locale.forLanguageTag(lang))
            assertTrue("$lang: blank", t.clearSelection.isNotBlank() && t.barName.isNotBlank())
            assertTrue("$lang: no count", t.selected(3).contains("3"))
            if (lang != "en") assertFalse("$lang still English", t.clearSelection == en.clearSelection)
        }
        assertEquals("Quitar selección", ChromeLanguage.bulkBarTexts(Locale.forLanguageTag("es-ES")).clearSelection)
    }
}
