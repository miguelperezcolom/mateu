package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.Locale
import junit.framework.TestCase

/** Saved views kept on the server: the same contract as libs/mateu savedViewsStore.server.test.ts. */
class SavedViewsServerTest : TestCase() {

    private val mapper = ObjectMapper()

    /** A server answering like the `_saved-views-*` actions. */
    private class Fake(private val mapper: ObjectMapper) {
        val calls = mutableListOf<String>()
        val kept = LinkedHashMap<String, MutableList<Map<String, Any?>>>()
        fun answer(action: String, p: Map<String, Any?>): JsonNode {
            calls.add(action)
            if (p["name"] == "refused") {
                return mapper.readTree("""{"messages":[{"variant":"error","text":"This listing has too many saved views. Delete some first."}]}""")
            }
            val views = kept.getOrPut(p["scope"] as String) { mutableListOf() }
            when (action) {
                "save" -> { views.removeIf { it["name"] == p["name"] }; views.add(mapOf("name" to p["name"], "values" to p["values"], "isDefault" to false)) }
                "delete" -> views.removeIf { it["name"] == p["name"] }
                "default" -> views.replaceAll { it + ("isDefault" to (it["name"] == p["name"])) }
            }
            val root = mapper.createObjectNode()
            val fragment: ObjectNode = root.putArray("fragments").addObject()
            fragment.putObject("data").set<JsonNode>("_savedViews", mapper.valueToTree(views))
            return root
        }
    }

    fun testEveryChangeGoesToTheServerAndItsAnswerIsKept() {
        val fake = Fake(mapper)
        val server = SavedViews.Server(fake::answer)
        assertFalse(server.loaded("/orders"))
        assertEquals(emptyList<SavedViews.View>(), server.load("/orders"))
        server.save("/orders", " Open ", mapOf("status" to "OPEN"))
        server.toggleDefault("/orders", "Open")
        assertEquals("Open", server.default("/orders")?.name)
        server.toggleDefault("/orders", "Open")
        assertNull(server.default("/orders"))
        server.delete("/orders", "Open")
        assertEquals(emptyList<String>(), server.cached("/orders").map { it.name })
        assertEquals(listOf("list", "save", "default", "default", "delete"), fake.calls)
    }

    fun testARefusalThrowsTheServersWordsAndTheListIsReadAgain() {
        val fake = Fake(mapper)
        val server = SavedViews.Server(fake::answer)
        server.save("/o", "Kept", mapOf("a" to 1))
        try {
            server.save("/o", "refused", mapOf("b" to 2))
            fail("refused")
        } catch (e: IllegalStateException) {
            assertTrue(e.message!!.contains("too many saved views"))
        }
        assertEquals(listOf("Kept"), server.cached("/o").map { it.name })
    }

    fun testAViewIsReconciledWithTheListingsFilters() {
        val filters = listOf(mapper.readTree("""{"fieldId":"amount","stereotype":"numberRange"}"""), mapper.readTree("""{"fieldId":"status"}"""))
        val keys = SavedViews.keysOf(filters)
        assertEquals(listOf("searchText", "amount_from", "amount_to", "status"), keys)
        val (values, dropped) = SavedViews.reconcile(
            SavedViews.View("Old", mapOf("searchText" to "x", "region" to "EU", "total_from" to 1, "status" to "A"), false), keys,
        )
        assertEquals(mapOf("searchText" to "x", "status" to "A"), values)
        assertEquals(listOf("region", "total"), dropped)
        assertEquals("Algunas condiciones de «Old» ya no se aplican: region, total", SavedViews.staleText(Locale.forLanguageTag("es"), "Old", dropped))
    }
}
