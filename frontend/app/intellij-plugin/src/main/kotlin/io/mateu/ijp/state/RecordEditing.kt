package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import io.mateu.ijp.api.text

/**
 * A Dialog / Drawer BOUND to its host's state (`DialogDto.boundStatePath` / `DrawerDto.boundStatePath`,
 * design A2): it edits a copy of a sub-tree of the host's state. The server puts Cancel (`bound-cancel`)
 * and Apply (`bound-apply`) in its footer; both are handled HERE, never sent: Apply writes the
 * overlay's state into the host's under the path (the host stays dirty until its own Save), Cancel
 * just closes. Pure: the AppContext wiring is in `openOverlay`.
 */
object BoundOverlays {
    const val APPLY = "bound-apply"
    const val CANCEL = "bound-cancel"

    /** The host-state key prefix the overlay edits, null when it is not bound. */
    fun pathOf(overlayMetadata: JsonNode): String? =
        overlayMetadata.text("boundStatePath").trim().trim('-').ifBlank { null }

    /** Whether [actionId] is one the bound overlay claims on the client. */
    fun claims(actionId: String): Boolean = actionId == APPLY || actionId == CANCEL

    /** What Apply writes into the host: every overlay key but the `_` markers, as `${path}-${key}`. */
    fun applied(path: String, overlayState: Map<String, Any?>): Map<String, Any?> =
        LinkedHashMap<String, Any?>().apply {
            overlayState.forEach { (k, v) -> if (!k.startsWith("_")) put("$path-$k", v) }
        }

    /**
     * Apply: the flattened dash keys go into [host] (they win on the server), and a NESTED object the
     * host already keeps at the path (`prices` → `roomRates`) gets the same values, so what the host
     * renders from either spelling agrees. Nothing is created where the host has no nested object.
     */
    fun writeInto(host: MutableMap<String, Any?>, path: String, overlayState: Map<String, Any?>, mapper: ObjectMapper) {
        host.putAll(applied(path, overlayState))
        val values = overlayState.filterKeys { !it.startsWith("_") }
        val segments = path.split('-').filter { it.isNotEmpty() }
        if (segments.isEmpty()) return
        val head = segments.first()
        if (!host.containsKey(head)) return
        nested(host[head], segments.drop(1), values, mapper)?.let { host[head] = it }
    }

    /** [node] with [values] laid over the object at [rest] under it — a copy, or null when there is none. */
    private fun nested(node: Any?, rest: List<String>, values: Map<String, Any?>, mapper: ObjectMapper): Any? {
        when (node) {
            is ObjectNode -> {
                val copy = node.deepCopy()
                if (rest.isEmpty()) {
                    values.forEach { (k, v) -> copy.set<JsonNode>(k, mapper.valueToTree(v)) }
                    return copy
                }
                val child = copy.get(rest.first()) ?: return null
                val updated = nested(child, rest.drop(1), values, mapper) ?: return null
                copy.set<JsonNode>(rest.first(), mapper.valueToTree(updated))
                return copy
            }
            is Map<*, *> -> {
                @Suppress("UNCHECKED_CAST")
                val copy = LinkedHashMap(node as Map<String, Any?>)
                if (rest.isEmpty()) {
                    copy.putAll(values)
                    return copy
                }
                if (!copy.containsKey(rest.first())) return null
                val updated = nested(copy[rest.first()], rest.drop(1), values, mapper) ?: return null
                copy[rest.first()] = updated
                return copy
            }
            else -> return null
        }
    }
}

/**
 * One Save across levels (design A2/A5): islands inside a host that take part in its save carry
 * `_hostSave` (the key their state is posted under). When the host runs a validationRequired action,
 * its request's componentState gets `_islands: {key: islandState}` for every such island that has
 * been LOADED — a lazy level never opened is left out (the host still carries its values).
 */
object HostSaveIslands {
    const val MARKER = "_hostSave"
    const val ISLANDS = "_islands"
    private const val LAZY_MARKER = "_lazy"

    /** The key an island takes part in its host's save under: its initialData's, else its route's. */
    fun keyOf(initialData: JsonNode?, route: String?): String? {
        initialData?.path(MARKER)?.takeIf { it.isTextual }?.asText()?.trim()?.ifBlank { null }?.let { return it }
        return queryParam(route, MARKER)
    }

    /** Whether the island is a lazy one (`_lazy=1`): it loads only once shown. */
    fun isLazy(route: String?): Boolean = queryParam(route, LAZY_MARKER).let { it == "1" || it == "true" }

    private fun queryParam(route: String?, name: String): String? {
        val query = route?.substringAfter('?', "")?.ifBlank { null } ?: return null
        return query.split('&').firstNotNullOfOrNull { pair ->
            val k = pair.substringBefore('=')
            if (k == name) java.net.URLDecoder.decode(pair.substringAfter('=', ""), Charsets.UTF_8).ifBlank { null } else null
        }
    }

    /** One loaded island: its host-save key and its current form state. */
    data class Loaded(val key: String, val state: Map<String, Any?>)

    /** [hostState] with the loaded islands posted under `_islands` (unchanged when there are none). */
    fun withIslands(hostState: Map<String, Any?>, islands: List<Loaded>): Map<String, Any?> {
        if (islands.isEmpty()) return hostState
        val posted = LinkedHashMap<String, Any?>()
        islands.forEach { posted[it.key] = LinkedHashMap(it.state).apply { putIfAbsent(MARKER, it.key) } }
        return LinkedHashMap(hostState).apply { put(ISLANDS, posted) }
    }
}

/** A lazy tab (`TabDto.lazy`, `@Tab(load = ON_OPEN)`): its panel is built the first time it is shown, then kept. */
class LazyPanels(private val lazy: List<Boolean>) {
    private val built = BooleanArray(lazy.size) { !lazy[it] }

    /** Whether tab [index] is built (a non-lazy tab always is). */
    fun isBuilt(index: Int): Boolean = built.getOrElse(index) { true }

    /** Tab [index] was selected: true the first time a lazy tab must now be built. */
    fun select(index: Int): Boolean {
        if (index !in built.indices || built[index]) return false
        built[index] = true
        return true
    }
}
