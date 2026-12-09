package io.mateu.ijp.offline

/**
 * Definition-only YAML pages offline (protocol.md §7) — port of `restSources.ts`: a page's calls of the
 * REST sources a dataset binds (`rest: {list, record, create, update, delete}` in offline.yaml) answered
 * from this computer's copy — a read searched with §3's rules, a write turned into a change of the log.
 */
object RestSources {

    /** One call of a catalogue source, as the renderer was about to make it. */
    data class Call(
        val ref: String,
        val method: String,
        val state: Row,
        val itemsPath: String? = null,
        val totalPath: String? = null,
        val urlTemplate: String? = null,
        val bodyTemplate: String? = null,
    )

    /** A local answer that stands for an HTTP refusal (a record the copy does not hold → 404). */
    class OfflineRestException(val status: Int) : RuntimeException("Offline answer: HTTP $status")

    data class Bound(val dataset: OfflineDataset, val binding: RestBinding, val role: String)

    fun bindingsOf(datasets: List<OfflineDataset>): Map<String, Bound> {
        val out = LinkedHashMap<String, Bound>()
        for (d in datasets) {
            val b = d.rest ?: continue
            for ((role, name) in listOf("list" to b.list, "record" to b.record, "create" to b.create, "update" to b.update, "delete" to b.delete)) {
                if (!name.isNullOrEmpty() && name !in out) out[name] = Bound(d, b, role)
            }
        }
        return out
    }

    fun templateVariables(vararg templates: String?): List<String> {
        val out = LinkedHashSet<String>()
        for (t in templates.filterNotNull()) {
            Regex("\\bstate\\s*(?:\\?\\.|\\.)\\s*([A-Za-z_$][\\w$]*)").findAll(t).forEach { out += it.groupValues[1] }
            Regex("\\bstate\\s*(?:\\?\\.)?\\[\\s*['\"]([^'\"]+)['\"]\\s*]").findAll(t).forEach { out += it.groupValues[1] }
        }
        return out.toList()
    }

    private val RESERVED = setOf("searchText", "page", "size", "sort")
    private fun blank(v: Any?) = v == null || (v is String && v.isBlank())

    fun fieldTypesOf(records: List<Row>): Map<String, String> {
        val out = LinkedHashMap<String, String>()
        for (r in records) for ((f, v) in r) {
            if (v == null) continue
            val type = when (v) {
                is Boolean -> "boolean"
                is Number -> if (v.toDouble() == Math.rint(v.toDouble())) "integer" else "number"
                is String -> "string"
                else -> "object"
            }
            val was = out[f]
            if (was == null || type == "string" || (was == "integer" && type == "number")) out[f] = type
        }
        return out
    }

    fun queryOf(call: Call): OfflineSearch.Query {
        val state = call.state
        val filters = LinkedHashMap<String, Any?>()
        val criteria = ArrayList<OfflineSearch.Criterion>()
        val ranges = LinkedHashMap<String, MutableMap<String, Any?>>()
        for (name in templateVariables(call.urlTemplate, call.bodyTemplate)) {
            if (name in RESERVED) continue
            val value = state[name]
            val range = Regex("^(.*)_(from|to)$").find(name)
            if (range != null) {
                val bounds = ranges.getOrPut(range.groupValues[1]) { HashMap() }
                if (!blank(value)) bounds[range.groupValues[2]] = value
                continue
            }
            if (value is List<*>) {
                val values = value.filterNot(::blank)
                if (values.isNotEmpty()) criteria += OfflineSearch.Criterion(name, "in", values)
                continue
            }
            if (!blank(value)) filters[name] = value
        }
        for ((field, b) in ranges) when {
            b.containsKey("from") && b.containsKey("to") -> criteria += OfflineSearch.Criterion(field, "between", listOf(b["from"], b["to"]))
            b.containsKey("from") -> criteria += OfflineSearch.Criterion(field, "gte", listOf(b["from"]))
            b.containsKey("to") -> criteria += OfflineSearch.Criterion(field, "lte", listOf(b["to"]))
        }
        val sort = state["sort"].asRows().map { OfflineSearch.Sort((it["fieldId"] ?: it["field"] ?: "").toString(), (it["direction"] ?: "ascending").toString()) }
        fun number(v: Any?, fallback: Int) = when (v) { is Number -> v.toInt(); is String -> v.trim().toDoubleOrNull()?.toInt() ?: fallback; else -> fallback }
        return OfflineSearch.Query(state["searchText"] as? String ?: "", filters, criteria, sort, number(state["page"], 0), number(state["size"], 0))
    }

    @Suppress("UNCHECKED_CAST")
    private fun atPath(target: MutableMap<String, Any?>, path: String, value: Any?) {
        val parts = path.split('.')
        var node = target
        for (p in parts.dropLast(1)) node = (node[p] as? MutableMap<String, Any?>) ?: LinkedHashMap<String, Any?>().also { node[p] = it }
        node[parts.last()] = value
    }

    fun answerList(bound: Bound, call: Call, records: List<StoredRecord>): Any? {
        val rows = records.filter { !it.deleted }.map { it.record }
        val fields = fieldTypesOf(rows)
        val searchable = bound.binding.searchable.ifEmpty { fields.filter { it.value in setOf("string", "integer", "number") }.keys.toList() }
        val paged = !call.totalPath.isNullOrEmpty()
        val query = queryOf(call).let { if (paged) it else it.copy(page = 0, size = 0) }
        val result = OfflineSearch.search(rows, query, OfflineSearch.Spec(fields, searchable))
        if (call.itemsPath.isNullOrEmpty()) return result.rows
        val out = LinkedHashMap<String, Any?>()
        atPath(out, call.itemsPath, result.rows)
        if (paged) atPath(out, call.totalPath!!, result.total)
        return out
    }

    private fun keyOf(bound: Bound, state: Row): String? = state[bound.dataset.key]?.takeUnless(::blank)?.toString()

    private fun writtenFields(call: Call, known: Row?): MutableMap<String, Any?> {
        val named = templateVariables(call.urlTemplate, call.bodyTemplate).filter { call.state.containsKey(it) }
        val keys = named.ifEmpty {
            call.state.keys.filter { !it.startsWith("_") && it != "crud_selected_items" && it !in RESERVED && (known == null || known.containsKey(it)) }
        }
        return LinkedHashMap<String, Any?>().apply { for (k in keys) put(k, call.state[k]) }
    }

    /** The local answer of [call] (a read from the copy, a write recorded as a change). */
    fun answer(ports: LocalChanges.Ports, bound: Bound, call: Call): Any? {
        val store = ports.store
        val d = bound.dataset
        return when (bound.role) {
            "list" -> answerList(bound, call, store.getRecords(d.name))
            "record" -> {
                val stored = keyOf(bound, call.state)?.let { store.getRecord(d.name, it) }
                if (stored == null || stored.deleted) throw OfflineRestException(404)
                LinkedHashMap(stored.record)
            }
            "create" -> {
                val record = writtenFields(call, null)
                if (blank(record[d.key])) record.remove(d.key)
                val key = LocalChanges.record(ports, d, LocalChanges.Change("create", record = record)).key
                record.apply { put(d.key, key) }
            }
            "update" -> {
                val stored = keyOf(bound, call.state)?.let { store.getRecord(d.name, it) }
                if (stored == null || stored.deleted) throw OfflineRestException(404)
                val record = LinkedHashMap(stored.record).apply { putAll(writtenFields(call, stored.record)); put(d.key, stored.record[d.key] ?: stored.key) }
                LocalChanges.record(ports, d, LocalChanges.Change("update", stored.key, record))
                record
            }
            else -> {
                val stored = keyOf(bound, call.state)?.let { store.getRecord(d.name, it) }
                if (stored != null && !stored.deleted) LocalChanges.record(ports, d, LocalChanges.Change("delete", stored.key))
                null
            }
        }
    }

    /**
     * The interceptor of every catalogue source call: a source no dataset binds goes [online] untouched;
     * a bound one is answered locally while [isOffline], or when [online] fails as a connection failure;
     * a record with a change not yet synced is answered from the copy even online. A DOWN dataset's writes
     * are never recorded.
     */
    fun intercept(ports: LocalChanges.Ports, datasets: List<OfflineDataset>, isOffline: () -> Boolean, call: Call, online: () -> Any?, afterWrite: () -> Unit = {}): Any? {
        val bound = bindingsOf(datasets)[call.ref] ?: return online()
        val writes = bound.role in setOf("create", "update", "delete")
        if (writes && bound.dataset.direction.lowercase() == "down") return online()
        val local = { answer(ports, bound, call).also { if (writes) afterWrite() } }
        if (isOffline()) return local()
        if (bound.role == "record") {
            val stored = keyOf(bound, call.state)?.let { ports.store.getRecord(bound.dataset.name, it) }
            if (stored != null && stored.localStatus != "clean") return local()
        }
        return try {
            online()
        } catch (e: Exception) {
            val kind = Failures.classify(e).kind
            if (kind == "offline" || kind == "timeout") local() else throw e
        }
    }
}
