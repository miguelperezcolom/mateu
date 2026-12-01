package io.mateu.ijp.offline

import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/** Finds a repo file by walking up from the working directory (the corpora live at the repo root). */
internal fun repoFile(path: String): File {
    var dir: File? = File("").absoluteFile
    while (dir != null) {
        val f = File(dir, path)
        if (f.isFile) return f
        dir = dir.parentFile
    }
    error("$path not found above ${File("").absolutePath}")
}

@Suppress("UNCHECKED_CAST")
internal fun readJson(path: String): Map<String, Any?> = ObjectMapper().readValue(repoFile(path), Map::class.java) as Map<String, Any?>

/**
 * The offline search corpus (conformance/client/offline-search.json, protocol.md §3) — written by the
 * Java reference from `CrudStore.find`'s default; the web, React Native and this desktop port run it.
 */
class OfflineSearchConformanceTest : TestCase() {

    @Suppress("UNCHECKED_CAST")
    fun testEveryCaseAnswersWhatTheServerAnswers() {
        val cases = readJson("conformance/client/offline-search.json")["cases"] as List<Map<String, Any?>>
        assertTrue(cases.size >= 40)
        val failures = ArrayList<String>()
        for (c in cases) {
            val spec = OfflineSearch.Spec(
                fields = c["fields"] as Map<String, String>?,
                searchable = c["searchable"] as List<String>?,
                enums = c["enums"] as Map<String, List<String>>?,
            )
            val query = OfflineSearch.Query(
                searchText = c["searchText"] as String?,
                filters = c["filters"] as Map<String, Any?>?,
                criteria = (c["criteria"] as List<Map<String, Any?>>?)?.map { OfflineSearch.Criterion(it["field"].toString(), it["operator"].toString(), it["values"] as List<Any?>?) },
                sort = (c["sort"] as List<Map<String, Any?>>?)?.map { OfflineSearch.Sort(it["field"].toString(), (it["direction"] ?: "ascending").toString()) },
                page = (c["page"] as Number?)?.toInt(),
                size = (c["size"] as Number?)?.toInt(),
            )
            val result = OfflineSearch.search(c["records"] as List<Row>, query, spec)
            val key = c["key"] as String? ?: "id"
            val expected = c["expected"] as Map<String, Any?>
            val keys = result.rows.map { it[key] }
            if (keys != expected["keys"] || result.total != (expected["total"] as Number).toInt()) {
                failures += "${c["name"]}: expected ${expected["keys"]} (${expected["total"]}), got $keys (${result.total})"
            }
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }
}
