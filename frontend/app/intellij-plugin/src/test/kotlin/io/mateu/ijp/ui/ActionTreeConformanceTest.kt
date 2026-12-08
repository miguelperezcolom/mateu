package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.io.File
import junit.framework.TestCase

/**
 * The hierarchical-actions corpus (conformance/client/action-enablement.json) — the same file the
 * web (the reference, libs/mateu actionTree.ts), Redwood and React Native suites run: which rows a
 * button's expressions see, whether an item is shown and enabled and why not, the entries of a menu
 * and which buttons go into "More ▾". Scopes run twice: as Jackson nodes (wire-backed state) and as
 * plain maps/lists (the live form state).
 */
class ActionTreeConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpus(): JsonNode {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/action-enablement.json")
            if (f.isFile) return mapper.readTree(f)
            dir = dir.parentFile
        }
        error("conformance/client/action-enablement.json not found above ${File("").absolutePath}")
    }

    @Suppress("UNCHECKED_CAST")
    private fun asMap(node: JsonNode): Map<String, Any?> =
        if (node.isObject) mapper.convertValue(node, Map::class.java) as Map<String, Any?> else emptyMap()

    private fun asNodes(node: JsonNode): Map<String, Any?> = node.fields().asSequence().associate { it.key to it.value }

    private fun scopes(scope: JsonNode): List<Pair<String, ActionTree.Scope>> = listOf(
        "maps" to ActionTree.Scope(
            state = asMap(scope.path("state")),
            data = asMap(scope.path("data")),
            appState = asMap(scope.path("appState")),
            appData = asMap(scope.path("appData")),
            selection = scope.path("selection").takeIf { it.isArray }?.let { mapper.convertValue(it, List::class.java) as List<Any?> }.orEmpty(),
        ),
        "nodes" to ActionTree.Scope(
            state = asNodes(scope.path("state")),
            data = scope.path("data").takeIf { it.isObject },
            appState = asNodes(scope.path("appState")),
            appData = scope.path("appData").takeIf { it.isObject },
            selection = scope.path("selection").takeIf { it.isArray }?.toList().orEmpty(),
        ),
    )

    fun testSelectionOf() {
        val failures = ArrayList<String>()
        for (c in corpus().path("selectionOf")) {
            val listingId = c.path("listingId").takeIf { it.isTextual }?.asText()
            for ((shape, state) in listOf("maps" to asMap(c.path("state")), "nodes" to asNodes(c.path("state")))) {
                val count = ActionTree.selectionOf(state, listingId).size
                if (count != c.path("expectedCount").asInt()) failures += "${c.path("name").asText()} [$shape]: got $count"
            }
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testEnablement() {
        val failures = ArrayList<String>()
        var count = 0
        for (c in corpus().path("enablement")) {
            for ((shape, scope) in scopes(c.path("scope"))) {
                count++
                val s = ActionTree.actionState(c.path("button"), scope)
                val actual = mapper.createObjectNode().apply {
                    put("visible", s.visible); put("enabled", s.enabled)
                    if (s.reason == null) putNull("reason") else put("reason", s.reason)
                    if (s.confirm == null) putNull("confirm") else put("confirm", s.confirm)
                }
                if (actual != c.path("expected")) failures += "${c.path("name").asText()} [$shape]: expected ${c.path("expected")}, got $actual"
            }
        }
        assertTrue("the corpus is not empty", count > 10)
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    /** An entry as the corpus writes it: kind/label/enabled, plus reason/confirm/children when set. */
    private fun shape(entries: List<ActionTree.MenuEntry>): JsonNode = mapper.createArrayNode().apply {
        for (e in entries) {
            val o: ObjectNode = addObject()
            when (e) {
                is ActionTree.MenuEntry.Heading -> { o.put("kind", "heading"); o.put("label", e.label) }
                is ActionTree.MenuEntry.Separator -> o.put("kind", "separator")
                is ActionTree.MenuEntry.Item -> {
                    o.put("kind", "item"); o.put("label", e.label); o.put("enabled", e.enabled)
                    e.reason?.let { o.put("reason", it) }
                    e.confirm?.let { o.put("confirm", it) }
                    e.children?.let { o.set<JsonNode>("children", shape(it)) }
                }
            }
        }
    }

    fun testMenus() {
        val failures = ArrayList<String>()
        for (c in corpus().path("menus")) {
            for ((shape, scope) in scopes(c.path("scope"))) {
                val actual = shape(ActionTree.menuEntries(c.path("items").toList(), scope))
                if (actual != c.path("expected")) failures += "${c.path("name").asText()} [$shape]: expected ${c.path("expected")}, got $actual"
            }
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testOverflow() {
        val failures = ArrayList<String>()
        for (c in corpus().path("overflow")) {
            val (inline, overflow) = ActionTree.overflowSplit(c.path("buttons").toList(), c.path("capacity").asInt())
            val actual = mapper.createObjectNode().apply {
                putArray("inline").apply { inline.forEach { add(it.path("label").asText()) } }
                putArray("overflow").apply { overflow.forEach { add(it.path("label").asText()) } }
            }
            if (actual != c.path("expected")) failures += "${c.path("name").asText()}: expected ${c.path("expected")}, got $actual"
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }
}
