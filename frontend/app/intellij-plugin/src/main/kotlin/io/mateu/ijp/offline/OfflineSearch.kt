package io.mateu.ijp.offline

import com.fasterxml.jackson.databind.ObjectMapper
import java.math.BigDecimal

/** A record as the wire carries it (a listing row map). */
typealias Row = Map<String, Any?>

/**
 * Offline search — what `CrudStore.find`'s default does on the server, over the records the desktop
 * holds, so a listing answers the SAME rows offline as online (design/offline/protocol.md §3). A line
 * by line port of the shared engine's `offlineSearch.ts`; held to `conformance/client/offline-search.json`
 * (`OfflineSearchConformanceTest`), the corpus the Java reference writes.
 *
 * JSON values arrive as Jackson reads them (String, Integer/Long/Double/BigDecimal, Boolean, List, Map):
 * numbers compare NUMERICALLY whatever their boxed type, the way JavaScript's `===` does (`3 == 3.0`).
 */
object OfflineSearch {

    data class Criterion(val field: String, val operator: String, val values: List<Any?>?)
    data class Sort(val field: String, val direction: String = "ascending")

    data class Query(
        val searchText: String? = null,
        val filters: Map<String, Any?>? = null,
        val criteria: List<Criterion>? = null,
        val sort: List<Sort>? = null,
        val page: Int? = null,
        val size: Int? = null,
    )

    /** What the engine knows of the records' fields (from the offline pack). */
    data class Spec(
        val fields: Map<String, String>? = null,
        /** the fields whose values make the searchable text (null: every non-boolean field of [fields]) */
        val searchable: List<String>? = null,
        /** enum field → its constants in declaration order */
        val enums: Map<String, List<String>>? = null,
    )

    data class Result(val rows: List<Row>, val total: Int, val pageNumber: Int, val pageSize: Int)

    private val TEMPORAL = setOf("date", "datetime", "dateTime", "time")
    private val NUMERIC = setOf("integer", "number", "decimal", "double", "long", "float")
    private val DECIMAL = setOf("number", "decimal", "double", "float")
    private val PRIMITIVES: Map<String, Pair<String, Any>> = mapOf(
        "booleanPrimitive" to ("boolean" to false),
        "integerPrimitive" to ("integer" to 0),
        "numberPrimitive" to ("number" to 0),
    )
    private val mapper = ObjectMapper()

    fun baseFieldType(type: String): String = PRIMITIVES[type]?.first ?: type

    fun isPrimitiveDefault(type: String?, value: Any?): Boolean =
        type != null && PRIMITIVES[type]?.let { same(it.second, value) } == true

    private fun isBlank(v: Any?): Boolean = v == null || (v is String && v.isBlank())

    /** JavaScript `===` over JSON values: numbers by value, everything else by equals. */
    fun same(a: Any?, b: Any?): Boolean {
        if (a is Number && b is Number) return a.toDouble() == b.toDouble()
        return a == b
    }

    /** `Double.toString`: the JVM's own (integral values keep a `.0`, E notation outside 1e-3..1e7). */
    fun javaDoubleText(n: Double): String = n.toString()

    /** A number printed as JavaScript's `String(n)` does (`3.0` → `3`). */
    fun jsNumberText(n: Number): String {
        if (n is Int || n is Long || n is Short || n is Byte) return n.toString()
        val d = n.toDouble()
        if (d.isNaN()) return "NaN"
        if (d.isInfinite()) return if (d > 0) "Infinity" else "-Infinity"
        if (d == Math.rint(d) && Math.abs(d) < 1e21) return BigDecimal(d).toBigInteger().toString()
        val abs = Math.abs(d)
        return if (abs >= 1e-6 && abs < 1e21) BigDecimal(d.toString()).stripTrailingZeros().toPlainString() else d.toString()
    }

    /** A value's text as the Java side prints it (`String.valueOf` of the typed value). */
    fun javaText(value: Any?, type: String? = null): String = when (value) {
        is Number -> if (type != null && type in DECIMAL) javaDoubleText(value.toDouble()) else jsNumberText(value)
        is Map<*, *>, is Collection<*> -> mapper.writeValueAsString(value)
        null -> "null"
        else -> value.toString()
    }

    private fun isIntegral(n: Number): Boolean = when (n) {
        is Int, is Long, is Short, is Byte -> true
        else -> n.toDouble().let { !it.isInfinite() && it == Math.rint(it) }
    }

    private fun typeOf(spec: Spec, field: String, value: Any?): String {
        spec.fields?.get(field)?.let { return baseFieldType(it) }
        return when (value) {
            is Number -> if (isIntegral(value)) "integer" else "number"
            is Boolean -> "boolean"
            else -> "string"
        }
    }

    private fun coerce(value: Any?, type: String): Any? {
        if (value == null) return null
        if (type in NUMERIC && value is String && value.isNotBlank()) value.trim().toDoubleOrNull()?.let { return it }
        if (type == "boolean" && value is String) return when (value) { "true" -> true; "false" -> false; else -> value }
        return value
    }

    private fun temporalKey(value: String, type: String): String = when {
        type == "time" && Regex("^\\d{2}:\\d{2}$").matches(value) -> "$value:00"
        (type == "datetime" || type == "dateTime") && Regex("T\\d{2}:\\d{2}$").containsMatchIn(value) -> "$value:00"
        else -> value
    }

    /** `CrudStore.compareValues`: nulls after everything, numbers numerically, enums by ordinal. */
    fun compareValues(a: Any?, b: Any?, type: String = "string", enumConstants: List<String>? = null): Int {
        if (a == null && b == null) return 0
        if (a == null) return 1
        if (b == null) return -1
        if (a is Number && b is Number) return a.toDouble().compareTo(b.toDouble()).coerceIn(-1, 1)
        if (a is Boolean && b is Boolean) return if (a == b) 0 else if (a) 1 else -1
        if (a is String && b is String) {
            if (type == "enum" && enumConstants != null) {
                val ia = enumConstants.indexOf(a)
                val ib = enumConstants.indexOf(b)
                if (ia >= 0 && ib >= 0) return ia - ib
            }
            val x = if (type in TEMPORAL) temporalKey(a, type) else a
            val y = if (type in TEMPORAL) temporalKey(b, type) else b
            return x.compareTo(y).coerceIn(-1, 1)
        }
        return javaText(a, type).compareTo(javaText(b, type)).coerceIn(-1, 1)
    }

    fun searchableTextOf(row: Row, spec: Spec): String {
        val fields = spec.searchable
            ?: spec.fields.orEmpty().filter { baseFieldType(it.value) != "boolean" }.keys.toList()
        return fields.filter { row[it] != null }
            .joinToString(" ") { javaText(row[it], baseFieldType(spec.fields?.get(it) ?: "string")) }
    }

    private fun matchesSearchText(row: Row, searchText: String?, spec: Spec): Boolean {
        if (isBlank(searchText)) return true
        val haystack = searchableTextOf(row, spec).lowercase()
        return searchText!!.trim().split(Regex("\\s+")).all { haystack.contains(it.lowercase()) }
    }

    private fun matchesFilters(row: Row, filters: Map<String, Any?>?, spec: Spec): Boolean {
        if (filters == null) return true
        for ((field, filterValue) in filters) {
            if (isBlank(filterValue)) continue
            if (isPrimitiveDefault(spec.fields?.get(field), filterValue)) continue
            val type = typeOf(spec, field, filterValue)
            if (type in TEMPORAL) continue
            if (filterValue is Map<*, *> || filterValue is Collection<*>) continue
            val rowValue = row[field]
            if (type == "string" && filterValue is String) {
                if (rowValue == null) return false
                if (!javaText(rowValue).lowercase().contains(filterValue.lowercase())) return false
            } else if (!same(coerce(filterValue, type), rowValue)) {
                return false
            }
        }
        return true
    }

    private fun matchesCriteria(row: Row, criteria: List<Criterion>?, spec: Spec): Boolean {
        for (criterion in criteria.orEmpty()) {
            val raw = criterion.values
            if (raw.isNullOrEmpty()) continue
            val rowValue = row[criterion.field] ?: return false
            val type = typeOf(spec, criterion.field, rowValue)
            val enums = spec.enums?.get(criterion.field)
            val values = raw.map { coerce(it, type) }
            fun cmp(bound: Any?) = compareValues(rowValue, bound, type, enums)
            when (criterion.operator) {
                "between" -> if (cmp(values[0]) < 0 || (values.size > 1 && cmp(values[1]) > 0)) return false
                "gte" -> if (cmp(values[0]) < 0) return false
                "lte" -> if (cmp(values[0]) > 0) return false
                "in" -> if (values.none { c -> same(c, rowValue) || (c != null && javaText(rowValue, type) == javaText(c, type)) }) return false
            }
        }
        return true
    }

    /** Searches, filters, sorts and pages [rows] exactly as the server's default `find` does. */
    fun search(rows: List<Row>, query: Query = Query(), spec: Spec = Spec()): Result {
        val all = rows.filter {
            matchesSearchText(it, query.searchText, spec) && matchesFilters(it, query.filters, spec) &&
                matchesCriteria(it, query.criteria, spec)
        }.toMutableList()
        val sorts = query.sort.orEmpty().filter { it.field.isNotBlank() }
        if (sorts.isNotEmpty()) {
            all.sortWith { a, b ->
                var out = 0
                for (s in sorts) {
                    val type = typeOf(spec, s.field, a[s.field] ?: b[s.field])
                    val c = compareValues(a[s.field], b[s.field], type, spec.enums?.get(s.field))
                    if (c != 0) { out = if (s.direction == "descending") -c else c; break }
                }
                out
            }
        }
        val size = query.size ?: 0
        val pageSize = if (size > 0) size else all.size
        val pageNumber = query.page ?: 0
        val from = minOf(pageNumber.toLong() * pageSize, all.size.toLong()).toInt()
        val to = minOf(from.toLong() + pageSize, all.size.toLong()).toInt()
        return Result(all.subList(from, to).toList(), all.size, pageNumber, pageSize)
    }
}
