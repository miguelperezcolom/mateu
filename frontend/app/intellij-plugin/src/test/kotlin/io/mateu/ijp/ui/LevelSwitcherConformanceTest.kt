package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The level switcher corpus (conformance/client/level-switcher.json): which trail levels switch,
 * where a pick goes, the siblings, the list shown, the recents and their keys. The same file runs in
 * libs/mateu (the reference), Redwood and React Native.
 */
class LevelSwitcherConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpusFile(): File {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/level-switcher.json")
            if (f.isFile) return f
            dir = dir.parentFile
        }
        error("conformance/client/level-switcher.json not found above ${File("").absolutePath}")
    }

    private fun strings(n: JsonNode?): List<String?>? =
        n?.takeIf { it.isArray }?.map { if (it.isNull) null else it.asText() }

    private fun textOrNull(n: JsonNode?): String? = n?.takeUnless { it.isNull || it.isMissingNode }?.asText()

    private fun named(n: JsonNode?): List<LevelSwitcher.Named>? =
        n?.takeIf { it.isArray }?.map { LevelSwitcher.Named(it.path("route").asText(), textOrNull(it.get("label"))) }

    private fun json(v: Any?): JsonNode = mapper.valueToTree(v)

    fun testTheLevelSwitcherCorpus() {
        val corpus = mapper.readTree(corpusFile())
        val failures = ArrayList<String>()
        var count = 0
        fun check(section: String, c: JsonNode, actual: JsonNode) {
            count++
            if (actual != c.path("expected")) failures += "$section ${c.path("name").asText()}: expected ${c.path("expected")}, got $actual"
        }
        for (c in corpus.path("switchable")) {
            check("switchable", c, json(LevelSwitcher.switchableLevels(LevelSwitcher.levelsOf(c.path("trail")))))
        }
        for (c in corpus.path("targets")) {
            val trail = LevelSwitcher.levelsOf(c.path("trail"))
            check("targets", c, json(LevelSwitcher.switchTarget(trail, c.path("index").asInt(), c.path("chosen").asText())))
        }
        for (c in corpus.path("siblings")) {
            val p = c.path("page")
            val options = if (p.isObject) {
                LevelSwitcher.siblingsOf(p.path("ids").map { it.asText() }, strings(p.get("routes")), strings(p.get("labels")), c.path("levelRoute").asText())
            } else {
                LevelSwitcher.siblingsOf(null as Sideways.RememberedPage?, c.path("levelRoute").asText())
            }
            check("siblings", c, json(options.map { mapOf("route" to it.route, "label" to it.label, "id" to it.id) }))
        }
        for (c in corpus.path("entries")) {
            val siblings = c.get("siblings")?.takeIf { it.isArray }?.map {
                LevelSwitcher.Option(it.path("route").asText(), textOrNull(it.get("label")), it.path("id").asText())
            }
            val entries = LevelSwitcher.switcherEntries(
                current = c.path("current").asText(),
                declared = named(c.get("declared")),
                siblings = siblings,
                recents = named(c.get("recents")),
                query = textOrNull(c.get("query")),
            )
            check("entries", c, json(entries.map { mapOf("route" to it.route, "text" to it.text, "current" to it.current, "recent" to it.recent) }))
        }
        for (c in corpus.path("recents")) {
            val v = c.path("visited")
            val visited = LevelSwitcher.Named(v.path("route").asText(), textOrNull(v.get("label")))
            val out = if (c.has("max")) LevelSwitcher.withRecent(named(c.get("recents")), visited, c.path("max").asInt())
            else LevelSwitcher.withRecent(named(c.get("recents")), visited)
            check("recents", c, json(out.map { mapOf("route" to it.route, "label" to it.label) }))
        }
        for (c in corpus.path("levelKeys")) {
            check("levelKeys", c, json(LevelSwitcher.levelKeyOf(LevelSwitcher.levelsOf(c.path("trail")), c.path("index").asInt())))
        }
        assertTrue("the corpus is not empty", count > 15)
        assertTrue(failures.joinToString("\n", "${failures.size} conformance cases failed:\n"), failures.isEmpty())
    }
}
