package io.mateu.ijp.schema

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.IdentityHashMap

/**
 * The `type:` values the authoring schema allows for a mapping at a path of a specs/ui file, resolved the cheap way:
 * every polymorphic family of specs-schema.json (Component above all, a `oneOf` of 125 branches) is a `type`
 * discriminator, so an ancestor's branch is picked by the ancestor's own `type:` value instead of by validating the
 * whole document against every branch, which is what IntelliJ's JSON-schema engine does — 24 s for a nested
 * component's `type:` on a laptop, a 100 s timeout on a CI VM.
 *
 * Pure: a path in, the values out; [SpecsTypeCompletionContributor] reads the path from the YAML PSI.
 */
class SpecsTypeValues(private val schema: JsonNode) {

    /** One move from a mapping or a sequence to its child. */
    sealed interface Hop {
        /** From a mapping, whose own `type:` is [mappingType] (null when it has none), into its key [key]. */
        data class Key(val key: String, val mappingType: String?) : Hop
        /** From a sequence into one of its items. */
        data object Item : Hop
    }

    /** An alternative of a schema node: the object schemas that all apply (an `allOf`, a `$ref`'s target, the node). */
    private class Alternative(val parts: List<JsonNode>)

    private val expanded = IdentityHashMap<JsonNode, List<Alternative>>()

    /**
     * The `type:` values allowed for the mapping reached from the document's root by [path], sorted; empty when the
     * path leaves the schema (the caller then lets the platform answer).
     */
    fun at(path: List<Hop>): List<String> {
        var nodes: List<JsonNode> = listOf(schema)
        for (hop in path) {
            nodes = when (hop) {
                is Hop.Key -> narrow(nodes, hop.mappingType).flatMap { alt -> alt.parts.mapNotNull { it.path("properties").get(hop.key) } }
                Hop.Item -> nodes.flatMap { node -> alternatives(node).flatMap { alt -> alt.parts.mapNotNull { it.get("items") } } }
            }
            if (nodes.isEmpty()) return emptyList()
        }
        return nodes.flatMap { alternatives(it) }.flatMap { typeValues(it) }.distinct().sorted()
    }

    /** The alternatives of [nodes] whose `type` allows [type]; those that say nothing of `type` if none does. */
    private fun narrow(nodes: List<JsonNode>, type: String?): List<Alternative> {
        val all = nodes.flatMap { alternatives(it) }
        if (type == null) return all
        val matching = all.filter { type in typeValues(it) }
        return matching.ifEmpty { all.filter { typeValues(it).isEmpty() } }
    }

    private fun typeValues(alt: Alternative): List<String> = alt.parts.flatMap { part ->
        val type = part.path("properties").path("type")
        buildList {
            if (type.has("const")) add(type.get("const").asText())
            type.path("enum").forEach { add(it.asText()) }
        }
    }

    /** [node] as a list of alternatives: `$ref` followed, `oneOf`/`anyOf` unioned, `allOf` combined. */
    private fun alternatives(node: JsonNode, depth: Int = 0): List<Alternative> {
        expanded[node]?.let { return it }
        if (depth > 32) return emptyList()
        val ref = node.get("\$ref")?.asText()
        val result: List<Alternative> = if (ref != null) {
            val target = resolve(ref) ?: return emptyList()
            alternatives(target, depth + 1).map { Alternative(it.parts + node) }
        } else {
            var alts = listOf(Alternative(listOf(node)))
            node.get("allOf")?.forEach { part ->
                val partAlts = alternatives(part, depth + 1)
                alts = alts.flatMap { a -> partAlts.map { p -> Alternative(a.parts + p.parts) } }
            }
            val union = (node.get("oneOf")?.toList().orEmpty() + node.get("anyOf")?.toList().orEmpty())
            if (union.isEmpty()) alts
            else union.flatMap { branch -> alternatives(branch, depth + 1) }.flatMap { b -> alts.map { a -> Alternative(a.parts + b.parts) } }
        }
        expanded[node] = result
        return result
    }

    private fun resolve(ref: String): JsonNode? {
        if (!ref.startsWith("#/")) return null
        var node: JsonNode = schema
        for (segment in ref.removePrefix("#/").split('/')) {
            node = node.get(segment.replace("~1", "/").replace("~0", "~")) ?: return null
        }
        return node
    }

    companion object {
        /** The bundled authoring schema (copied from backend/shared/uidl at build time), read once. */
        val bundled: SpecsTypeValues? by lazy {
            SpecsTypeValues::class.java.getResourceAsStream("/schema/specs-schema.json")
                ?.use { SpecsTypeValues(ObjectMapper().readTree(it)) }
        }
    }
}
