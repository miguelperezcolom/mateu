package io.mateu.ijp.api

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper

/**
 * A REST call that the SERVICE refused (a direct call's error status, or the `_restfetchError` the
 * server reports for a proxied one): its status, what it said ([detail]) and the fields its answer
 * names ([fieldErrors], field → message). An IllegalStateException, as the failures it replaces.
 */
class ServiceRestException(
    val status: Int,
    val detail: String?,
    val fieldErrors: Map<String, String> = emptyMap(),
) : IllegalStateException(detail ?: ("The request failed" + if (status > 0) " (HTTP $status)" else ""))

/**
 * What a failed REST call's error body says — the toast's text ([messageOf]) and the fields it names
 * ([fieldErrorsOf]) — the rule of libs/mateu serviceMessage.ts and the servers' ServiceFieldErrors,
 * pinned by conformance/client/service-errors.json (ServiceErrorsConformanceTest).
 */
object ServiceErrors {
    private val mapper = ObjectMapper()
    private val containers = listOf("errors", "invalid-params", "invalidParams", "fieldErrors", "violations", "detail")
    private val fieldKeys = listOf("field", "name", "property", "propertyPath", "param", "pointer", "path", "loc")
    private val messageKeys = listOf("message", "reason", "detail", "msg", "defaultMessage", "title")
    private val locRoots = setOf("body", "query", "path", "header", "cookie")
    private const val MAX = 300
    private const val MAX_FIELDS = 50

    fun messageOf(body: String?): String? {
        if (body.isNullOrBlank()) return null
        val text = body.trim()
        if (text.startsWith("{")) {
            val json = try { mapper.readTree(text) } catch (e: Exception) { return null }
            if (json == null || !json.isObject) return null
            for (key in listOf("message", "detail", "error", "title")) {
                val value = json.get(key) ?: continue
                if (value.isTextual && value.asText().isNotBlank()) return clipped(value.asText())
                if (value.isObject) {
                    val nested = value.get("message")
                    if (nested != null && nested.isTextual && nested.asText().isNotBlank()) return clipped(nested.asText())
                }
            }
            return null
        }
        if (text.startsWith("<") || text.startsWith("[") || text.length > MAX) return null
        return clipped(text)
    }

    fun fieldErrorsOf(body: String?): Map<String, String>? {
        if (body == null) return null
        val text = body.trim()
        if (!text.startsWith("{")) return null
        val json = try { mapper.readTree(text) } catch (e: Exception) { return null }
        if (json == null || !json.isObject) return null
        for (key in containers) {
            val value = json.get(key) ?: continue
            if (key == "detail" && !value.isArray) continue
            val found = read(value)
            if (found.isNotEmpty()) return found
        }
        return null
    }

    /** The form field a service's field name lands on: same id, else ignoring case, else dots as `a-b`. */
    fun fieldTarget(name: String, fieldIds: Collection<String>): String? {
        if (name in fieldIds) return name
        val lower = name.lowercase()
        val dashed = lower.replace('.', '-')
        return fieldIds.firstOrNull { it.lowercase() == lower } ?: fieldIds.firstOrNull { it.lowercase() == dashed }
    }

    private fun read(value: JsonNode): Map<String, String> {
        val out = LinkedHashMap<String, String>()
        if (value.isArray) {
            for (entry in value) {
                if (out.size >= MAX_FIELDS) break
                if (!entry.isObject) continue
                val field = fieldKeys.firstNotNullOfOrNull { k -> fieldName(entry.get(k), k == "loc") }
                val message = messageKeys.firstNotNullOfOrNull { k -> entry.get(k)?.takeIf { it.isTextual }?.let { clipped(it.asText()) } }
                if (field != null && message != null) out.putIfAbsent(field, message)
            }
        } else if (value.isObject) {
            for ((key, v) in value.properties()) {
                if (out.size >= MAX_FIELDS) break
                val message = when {
                    v.isTextual -> clipped(v.asText())
                    v.isArray -> v.firstNotNullOfOrNull { m -> if (m.isTextual) clipped(m.asText()) else null }
                    else -> null
                }
                val field = normalized(key)
                if (field != null && message != null) out.putIfAbsent(field, message)
            }
        }
        return out
    }

    private fun fieldName(node: JsonNode?, loc: Boolean): String? {
        if (node == null) return null
        if (loc && node.isArray) {
            val parts = node.map { it.asText() }.toMutableList()
            if (parts.isNotEmpty() && parts[0] in locRoots) parts.removeAt(0)
            return if (parts.isEmpty()) null else parts.joinToString(".")
        }
        return if (node.isTextual) normalized(node.asText()) else null
    }

    /** `#/a/b`, `/a/b` → `a.b`; `$.a` → `a`; blank → null. */
    private fun normalized(raw: String): String? {
        var s = raw.trim()
        if (s.startsWith("#")) s = s.substring(1)
        s = when {
            s.startsWith("/") -> s.substring(1).split('/').joinToString(".")
            s.startsWith("$.") -> s.substring(2)
            s == "$" -> ""
            else -> s
        }
        return s.ifBlank { null }
    }

    private fun clipped(text: String): String? {
        val clean = text.replace(Regex("[\\u0000-\\u0009\\u000b-\\u001f\\u007f]"), "").replace(Regex("\\s+"), " ").trim()
        if (clean.isEmpty()) return null
        return if (clean.length > MAX) clean.substring(0, MAX - 1) + "…" else clean
    }
}
