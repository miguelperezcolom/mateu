package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * Saved views for a crud listing — parity with the web `savedViewsStore`: named snapshots of the
 * search conditions (searchText + filter state keys, range bounds included), one optionally the
 * default (auto-applied on first load), persisted per crud route in [UserPrefs] (the IDE PropertiesComponent).
 *
 * Serialized as a JSON array of plain maps via a Java-shaped ObjectMapper (no Kotlin databind module
 * needed): each entry is {name, values(map), isDefault}.
 *
 * When the app keeps them on the SERVER (`AppDto.savedViewsOnServer`, a signed-in caller), the
 * session holds a [Server] instead: its views live in memory (never in the IDE's settings), are
 * fetched once per listing and every change is sent to the app's `_saved-views-*` actions.
 */
object SavedViews {

    private val mapper = ObjectMapper()
    private fun key(scope: String) = "mateu.views.${scope.ifBlank { "_" }}"

    class View(val name: String, val values: Map<String, Any?>, val isDefault: Boolean)

    fun list(scope: String): List<View> {
        val raw = UserPrefs.get(key(scope)) ?: return emptyList()
        return runCatching { viewsOf(mapper.readTree(raw)) }.getOrDefault(emptyList())
    }

    /** Views from a JSON array of {name, values, isDefault}. */
    fun viewsOf(array: JsonNode?): List<View> {
        if (array == null || !array.isArray) return emptyList()
        return array.mapNotNull { e ->
            val name = e.path("name").takeIf { it.isTextual }?.asText() ?: return@mapNotNull null
            @Suppress("UNCHECKED_CAST")
            val values = (mapper.convertValue(e.path("values"), Map::class.java) as? Map<String, Any?>) ?: emptyMap()
            View(name, values, e.path("isDefault").asBoolean(false))
        }
    }

    private fun persist(scope: String, views: List<View>) {
        if (views.isEmpty()) {
            UserPrefs.unset(key(scope))
            return
        }
        val arr = views.map { mapOf("name" to it.name, "values" to it.values, "isDefault" to it.isDefault) }
        UserPrefs.set(key(scope), mapper.writeValueAsString(arr))
    }

    /** Save (or replace, matching by name) a view. Empty name / empty snapshot ignored. */
    fun save(scope: String, name: String, values: Map<String, Any?>) {
        val n = name.trim()
        if (n.isEmpty() || values.isEmpty()) return
        val views = list(scope).filter { it.name != n }.toMutableList()
        views.add(View(n, values, false))
        persist(scope, views)
    }

    fun delete(scope: String, name: String) = persist(scope, list(scope).filter { it.name != name })

    /** Renames a view (values and star stay); an empty or taken name is ignored. */
    fun rename(scope: String, name: String, newName: String) {
        val n = newName.trim()
        val views = list(scope)
        if (n.isEmpty() || n == name || views.any { it.name == n }) return
        persist(scope, views.map { if (it.name == name) View(n, it.values, it.isDefault) else it })
    }

    // ── the listing's LAYOUT in a view (the web's savedViewsStore: same keys, same shapes) ──────
    const val SORT_KEY = "_sort"
    const val PAGE_SIZE_KEY = "_pageSize"
    val LAYOUT_KEYS = setOf(SORT_KEY, "_columnOrder", "_hiddenColumns", PAGE_SIZE_KEY)

    /** The sort ([{field, direction}], Pageable's shape) and page size as view values — only what is not the default. */
    fun layoutValues(sort: Any?, pageSize: Any?, defaultPageSize: Int): Map<String, Any?> {
        val out = LinkedHashMap<String, Any?>()
        val entries = (sort as? List<*>).orEmpty().mapNotNull { s ->
            val m = s as? Map<*, *> ?: return@mapNotNull null
            val field = (m["fieldId"] ?: m["field"])?.toString()?.ifBlank { null } ?: return@mapNotNull null
            val direction = m["direction"]?.toString()?.ifBlank { null } ?: return@mapNotNull null
            "$field:$direction"
        }
        if (entries.isNotEmpty()) out[SORT_KEY] = entries
        val size = (pageSize as? Number)?.toInt() ?: pageSize?.toString()?.toIntOrNull()
        if (size != null && size > 0 && size != defaultPageSize) out[PAGE_SIZE_KEY] = size
        return out
    }

    private fun stringList(value: Any?): List<String> = when (value) {
        is List<*> -> value.mapNotNull { it?.toString()?.ifBlank { null } }
        is String -> if (value.isBlank()) emptyList() else value.split(",")
        else -> emptyList()
    }

    /** A view's sort, in the Pageable shape the search sends. */
    fun sortOf(values: Map<String, Any?>): List<Map<String, Any?>> = stringList(values[SORT_KEY]).map { entry ->
        val at = entry.lastIndexOf(':')
        val field = if (at > 0) entry.substring(0, at) else entry
        mapOf("field" to field, "fieldId" to field, "direction" to if (at > 0) entry.substring(at + 1) else "ascending")
    }

    fun pageSizeOf(values: Map<String, Any?>): Int? =
        ((values[PAGE_SIZE_KEY] as? Number)?.toInt() ?: values[PAGE_SIZE_KEY]?.toString()?.toIntOrNull())?.takeIf { it > 0 }

    /** Toggle the default flag on [name], clearing it from every other view in the scope. */
    fun toggleDefault(scope: String, name: String) =
        persist(scope, list(scope).map { View(it.name, it.values, if (it.name == name) !it.isDefault else false) })

    fun default(scope: String): View? = list(scope).firstOrNull { it.isDefault }

    /** The views an answer carries (`data._savedViews`); throws with the server's words on a refusal. */
    fun answerOf(increment: JsonNode): List<View> {
        for (fragment in increment.path("fragments")) {
            val views = fragment.path("data").path("_savedViews")
            if (views.isArray) return viewsOf(views)
        }
        val refusal = increment.path("messages").firstOrNull { it.path("variant").asText() in setOf("error", "warning") }
        throw IllegalStateException(
            refusal?.path("text")?.asText()?.ifBlank { null } ?: refusal?.path("title")?.asText()?.ifBlank { null }
                ?: "The saved views could not be updated",
        )
    }

    /**
     * The views of one app kept on its server. [call] runs `_saved-views-<action>` and answers the
     * increment (blocking: call it off the EDT). Reads answer from memory; a refusal throws.
     */
    class Server(private val call: (action: String, parameters: Map<String, Any?>) -> JsonNode) {
        private val cache = ConcurrentHashMap<String, List<View>>()

        fun loaded(scope: String) = cache.containsKey(scope)

        fun cached(scope: String): List<View> = cache[scope] ?: emptyList()

        /** Fetches a listing's views (blocking). A failure leaves what was known. */
        fun load(scope: String): List<View> {
            runCatching { answerOf(call("list", mapOf("scope" to scope))) }
                .onSuccess { cache[scope] = it }
                .onFailure { cache.putIfAbsent(scope, emptyList()) }
            return cached(scope)
        }

        private fun send(scope: String, action: String, parameters: Map<String, Any?>) {
            try {
                cache[scope] = answerOf(call(action, mapOf("scope" to scope) + parameters))
            } catch (e: Exception) {
                cache.remove(scope)
                load(scope)
                throw e
            }
        }

        fun save(scope: String, name: String, values: Map<String, Any?>) =
            send(scope, "save", mapOf("name" to name.trim(), "values" to values, "isDefault" to false))

        fun delete(scope: String, name: String) = send(scope, "delete", mapOf("name" to name))

        fun rename(scope: String, name: String, newName: String) =
            send(scope, "rename", mapOf("name" to name, "newName" to newName.trim()))

        fun toggleDefault(scope: String, name: String) {
            val now = cached(scope).firstOrNull { it.isDefault }?.name
            send(scope, "default", mapOf("name" to if (now == name) null else name))
        }

        fun default(scope: String): View? = cached(scope).firstOrNull { it.isDefault }
    }

    /** A view's conditions as they apply NOW: keys the listing no longer has are dropped and named. */
    fun reconcile(view: View, knownKeys: Collection<String>): Pair<Map<String, Any?>, List<String>> {
        val kept = LinkedHashMap<String, Any?>()
        val dropped = LinkedHashSet<String>()
        for ((k, v) in view.values) {
            when {
                k in LAYOUT_KEYS -> kept[k] = v // the layout is not a condition: a sort of a lost column is ignored by the server
                k in knownKeys -> kept[k] = v
                else -> dropped.add(k.replace(Regex("_(from|to)$"), ""))
            }
        }
        return kept to dropped.toList()
    }

    /** The state keys of a listing's filters (ranges: both bounds) + searchText. */
    fun keysOf(filters: List<JsonNode>): List<String> = listOf("searchText") + filters.flatMap { f ->
        val id = f.path("fieldId").asText()
        val st = f.path("stereotype").asText()
        if (st == "dateRange" || st == "numberRange") listOf("${id}_from", "${id}_to") else listOf(id)
    }.filter { it.isNotBlank() }

    private val STALE = mapOf(
        "en" to "Some conditions of “%s” no longer apply: %s",
        "es" to "Algunas condiciones de «%s» ya no se aplican: %s",
        "fr" to "Certaines conditions de « %s » ne s’appliquent plus : %s",
        "de" to "Einige Bedingungen von „%s“ gelten nicht mehr: %s",
        "pt" to "Algumas condições de “%s” já não se aplicam: %s",
        "it" to "Alcune condizioni di «%s» non si applicano più: %s",
    )

    fun staleText(locale: Locale?, name: String, dropped: List<String>): String =
        ChromeLanguage.pick(locale, STALE).format(name, dropped.joinToString(", "))
}
