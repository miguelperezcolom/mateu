package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import junit.framework.TestCase

/** A listing's rows as a dataset (a collection-detail page's list): mirrors RN's datasetTree tests. */
class DatasetTreeTest : TestCase() {

    private val mapper = ObjectMapper()
    private fun json(s: String) = mapper.readTree(s)

    private val tree = json(
        """{"collection":{"page":{"content":[
          {"id":"europe","title":"Europe","viewable":false,"children":[
            {"id":"spain","title":"Spain","viewable":false,"children":[
              {"id":"palma","title":"Palma","children":[]},
              {"id":"madrid","title":"Madrid","children":[]}]}]},
          {"id":"americas","title":"Americas","viewable":false,"children":[{"id":"cancun","title":"Cancún"}]}]}}}""",
    )

    fun testAListingReadsItsOwnRowsInThePageData() {
        val own = DatasetTree.ownListing(tree, "collection")
        assertEquals(listOf("europe", "americas"), DatasetTree.rowsOf(own).map { it.path("id").asText() })
        val crud = json("""{"crud":{"page":{"content":[{"id":"a"}]}}}""")
        assertEquals("a", DatasetTree.rowsOf(DatasetTree.ownListing(crud, "other")).single().path("id").asText())
        val bare = json("""{"content":[{"id":"b"}]}""")
        assertEquals("b", DatasetTree.rowsOf(DatasetTree.ownListing(bare, "")).single().path("id").asText())
        assertTrue(DatasetTree.rowsOf(json("{}")).isEmpty())
        assertEquals(1, DatasetTree.rowsOf(json("""[{"id":"c"}]""")).size)
    }

    fun testTheSelectedRowIsTheSelectedIdElseTheRouteOnScreen() {
        assertTrue(DatasetTree.isSelected(json("""{"id":"h2"}"""), "h2", null, null))
        assertTrue(DatasetTree.isSelected(json("""{"id":2}"""), "2", null, null))
        assertFalse(DatasetTree.isSelected(json("""{"id":"h1"}"""), "h2", null, null))
        assertFalse(DatasetTree.isSelected(json("""{"title":"x"}"""), "h2", null, null))
        assertFalse(DatasetTree.isSelected(json("""{"id":"h2","__mateuGroup":{}}"""), "h2", null, null))
        assertFalse(DatasetTree.isSelected(null, "h2", null, null))
        val template = "collection-detail-tree/\${row.id}"
        assertTrue(DatasetTree.isSelected(json("""{"id":"madrid"}"""), null, template, "/collection-detail-tree/madrid"))
        assertTrue(DatasetTree.isSelected(json("""{"id":"madrid"}"""), "", template, "yaml/collection-detail-tree/madrid?x=1"))
        assertFalse(DatasetTree.isSelected(json("""{"id":"palma"}"""), null, template, "/collection-detail-tree/madrid"))
        assertFalse(DatasetTree.isSelected(json("""{"title":"x"}"""), null, template, "/collection-detail-tree/madrid"))
        assertFalse(DatasetTree.isSelected(json("""{"id":"madrid"}"""), null, null, "/collection-detail-tree/madrid"))
    }

    fun testThePathToTheSelectedRowRevealsItsGroups() {
        val rows = DatasetTree.rowsOf(DatasetTree.ownListing(tree, "collection"))
        assertEquals(listOf("europe", "spain", "madrid"), DatasetTree.pathTo(rows) { it.path("id").asText() == "madrid" }.map { it.path("id").asText() })
        assertTrue(DatasetTree.pathTo(rows) { it.path("id").asText() == "nope" }.isEmpty())
    }
}
