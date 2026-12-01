package io.mateu.ijp.offline

import com.fasterxml.jackson.databind.ObjectMapper
import io.mateu.ijp.state.Expressions

/**
 * Local answers (protocol.md §2 `_offline-pack`, §4) — port of `localAnswers.ts`: from an offline pack
 * and the records held here, the UIIncrement the SERVER would have sent, so the renderer draws an
 * offline listing / record / form with its ordinary code.
 */
object LocalAnswers {

    private val mapper = ObjectMapper()
    private const val REPLACE = "Replace"

    data class Route(val kind: String, val key: String? = null)

    private fun trimSlashes(s: String) = s.trim('/')

    /** `{pack}` list, `{pack}/new`, `{pack}/{key}`, `{pack}/{key}/edit` — or null. */
    fun routeOf(pack: OfflinePack, route: String): Route? {
        val base = trimSlashes(pack.route)
        val path = trimSlashes(route.substringBefore('?'))
        if (base != "" && path != base && !path.startsWith("$base/")) return null
        val rest = trimSlashes(if (base == "") path else path.substring(base.length))
        if (rest == "") return Route("list")
        val parts = rest.split('/').map { java.net.URLDecoder.decode(it.replace("+", "%2B"), Charsets.UTF_8) }
        if (parts.size == 1) return if (parts[0] == "new") Route("create") else Route("view", parts[0])
        if (parts.size == 2 && parts[1] == "edit") return Route("edit", parts[0])
        return null
    }

    @Suppress("UNCHECKED_CAST")
    fun <T> deepCopy(v: T): T = if (v == null) v else mapper.readValue(mapper.writeValueAsString(v), Any::class.java) as T

    private fun replaceTemplateId(value: Any?, templateId: String, key: String): Any? = when (value) {
        is String -> if (value.contains(templateId)) value.replace(templateId, key) else value
        is List<*> -> value.map { replaceTemplateId(it, templateId, key) }
        is Map<*, *> -> LinkedHashMap<String, Any?>().apply { value.forEach { (k, v) -> put(k.toString(), replaceTemplateId(v, templateId, key)) } }
        else -> value
    }

    /** Binds a template answer to one record (null record = a blank create form). */
    @Suppress("UNCHECKED_CAST")
    fun bindTemplate(template: Any?, templateId: String, key: String?, record: Row?): MutableMap<String, Any?>? {
        if (template == null) return null
        val bound = (if (key == null) deepCopy(template) else replaceTemplateId(deepCopy(template), templateId, key)) as MutableMap<String, Any?>
        if (record == null) return bound
        val fragments = (bound["fragments"] as? List<*>).orEmpty().filterIsInstance<MutableMap<String, Any?>>()
        var applied = false
        for (f in fragments) {
            val state = f["state"]
            if (state is Map<*, *>) {
                f["state"] = LinkedHashMap(state as Map<String, Any?>).apply { putAll(record) }
                applied = true
            }
        }
        if (!applied) fragments.firstOrNull { it["component"] != null }?.let { it["state"] = LinkedHashMap(record) }
        return bound
    }

    /** The local answer of a LOAD of [route] (null: not a route the pack answers, or no such record). */
    @Suppress("UNCHECKED_CAST")
    fun answerLoad(pack: OfflinePack, route: String, record: StoredRecord?): MutableMap<String, Any?>? {
        val at = routeOf(pack, route) ?: return null
        if (at.kind == "list") return deepCopy(pack.list) as? MutableMap<String, Any?>
        if (at.kind == "create") return bindTemplate(pack.create, pack.templateId, null, null)
        if (record == null || record.deleted) return null
        return bindTemplate(if (at.kind == "view") pack.view else pack.edit, pack.templateId, record.key, record.record)
    }

    // ── search ─────────────────────────────────────────────────────────────────────────────

    private fun walk(node: Any?, visit: (Map<*, *>) -> Unit) {
        when (node) {
            is List<*> -> node.forEach { walk(it, visit) }
            is Map<*, *> -> { visit(node); node.values.forEach { walk(it, visit) } }
        }
    }

    /** The id of the listing in the pack's list answer (the key its search data goes under). */
    fun crudIdOf(pack: OfflinePack): String {
        var id: String? = null
        walk(pack.list) { n ->
            val meta = n["metadata"] as? Map<*, *>
            if (id == null && meta != null && (meta["type"] == "Crud" || meta["type"] == "Crudl") && n["id"] is String) id = n["id"] as String
        }
        return id ?: "crud"
    }

    private val RANGE = setOf("dateRange", "numberRange", "dateTimeRange")

    private fun fieldTypeOf(f: Row): String {
        if ((f["options"] as? List<*>)?.isNotEmpty() == true) return "enum"
        return when (val dt = f.str("dataType")) {
            "booleanPrimitive", "integerPrimitive", "numberPrimitive" -> dt
            "integer" -> "integer"
            "number", "money" -> "number"
            "bool", "boolean" -> "boolean"
            "date" -> "date"
            "dateTime" -> "datetime"
            "time" -> "time"
            else -> "string"
        }
    }

    fun searchSpecOf(pack: OfflinePack): OfflineSearch.Spec {
        val fields = LinkedHashMap<String, String>()
        val enums = LinkedHashMap<String, List<String>>()
        for (f in pack.filters) {
            val id = f.str("fieldId") ?: continue
            fields[id] = fieldTypeOf(f)
            if (fields[id] == "enum") enums[id] = (f["options"] as List<*>).map { o -> ((o as? Map<*, *>)?.get("value") ?: o).toString() }
        }
        fields.putAll(pack.fieldTypes)
        return OfflineSearch.Spec(fields, pack.searchable ?: emptyList(), enums)
    }

    private fun blank(v: Any?) = v == null || (v is String && v.isBlank())

    private fun multiValues(raw: Any?): List<String>? = when {
        raw is List<*> -> raw.map { it.toString() }.filter { it.isNotBlank() }
        raw is String && raw.contains(',') -> raw.split(',').map { it.trim() }.filter { it.isNotEmpty() }
        else -> null
    }

    /** The search request a listing's state makes (Java `FilterCriteriaBuilder`). */
    fun searchQueryOf(pack: OfflinePack, state: Row = emptyMap()): OfflineSearch.Query {
        val filters = LinkedHashMap<String, Any?>()
        val criteria = ArrayList<OfflineSearch.Criterion>()
        val spec = searchSpecOf(pack)
        for (f in pack.filters) {
            val id = f.str("fieldId") ?: continue
            val type = spec.fields?.get(id)
            if (f.str("stereotype") in RANGE || type == "date" || type == "datetime") {
                val from = state["${id}_from"].takeUnless(::blank)
                val to = state["${id}_to"].takeUnless(::blank)
                when {
                    from != null && to != null -> criteria += OfflineSearch.Criterion(id, "between", listOf(from, to))
                    from != null -> criteria += OfflineSearch.Criterion(id, "gte", listOf(from))
                    to != null -> criteria += OfflineSearch.Criterion(id, "lte", listOf(to))
                }
                continue
            }
            val many = if (type == "enum") multiValues(state[id]) else null
            if (many != null) {
                if (many.isNotEmpty()) criteria += OfflineSearch.Criterion(id, "in", many)
                continue
            }
            if (state.containsKey(id)) filters[id] = state[id]
        }
        val sort = state["sort"].asRows().map { OfflineSearch.Sort((it["fieldId"] ?: it["field"] ?: "").toString(), (it["direction"] ?: "ascending").toString()) }
        return OfflineSearch.Query(
            searchText = state["searchText"] as? String ?: "",
            filters = filters, criteria = criteria, sort = sort,
            page = (state["page"] as? Number)?.toInt() ?: 0,
            size = (state["size"] as? Number)?.toInt() ?: 0,
        )
    }

    private fun increment(fragments: List<Row>, messages: List<Row> = emptyList(), commands: List<Row> = emptyList()): MutableMap<String, Any?> =
        linkedMapOf("messages" to messages, "commands" to commands, "fragments" to fragments)

    /** The local answer of the listing's `search` action. */
    fun answerSearch(pack: OfflinePack, records: List<StoredRecord>, state: Row = emptyMap(), initiator: String? = null): MutableMap<String, Any?> {
        val result = OfflineSearch.search(records.filter { !it.deleted }.map { it.record }, searchQueryOf(pack, state), searchSpecOf(pack))
        val content = result.rows.mapIndexed { i, row -> LinkedHashMap(row).apply { put("_rowNumber", result.pageNumber * result.pageSize + i) } }
        return increment(listOf(linkedMapOf(
            "targetComponentId" to initiator, "component" to null, "state" to null, "action" to REPLACE,
            "data" to mapOf(crudIdOf(pack) to mapOf("page" to linkedMapOf(
                "content" to content, "pageNumber" to result.pageNumber, "pageSize" to result.pageSize, "totalElements" to result.total,
            ))),
        )))
    }

    // ── lookups ────────────────────────────────────────────────────────────────────────────

    fun lookupOf(pack: OfflinePack, fieldId: String): OfflineLookup? = when (val l = pack.lookups[fieldId]) {
        null -> null
        is String -> OfflineLookup(l)
        is Map<*, *> -> l.asRow()?.let { OfflineLookup(it.str("dataset").orEmpty(), it.str("labelField"), (it["searchable"] as? List<*>)?.map(Any?::toString)) }
        else -> null
    }

    fun lookupFieldOfAction(actionId: String): String? = if (actionId.startsWith("search-")) actionId.removePrefix("search-") else null

    private val LABEL_FIELDS = listOf("name", "title", "label", "description")

    private fun labelOf(row: Row, lookup: OfflineLookup, key: String): String {
        val field = lookup.labelField ?: LABEL_FIELDS.find { (row[it] as? String)?.isNotEmpty() == true }
        return field?.let { row[it] }?.toString() ?: key
    }

    fun lookupLabelOf(lookup: OfflineLookup, key: String, row: Row?) = if (row != null) labelOf(row, lookup, key) else key

    data class LookupKeys(val field: String, val lookup: OfflineLookup, val keys: List<String>)

    fun lookupKeysOf(pack: OfflinePack, record: Row): List<LookupKeys> = pack.lookups.keys.mapNotNull { field ->
        val lookup = lookupOf(pack, field) ?: return@mapNotNull null
        val raw = record[field]
        if (raw == null || raw == "") return@mapNotNull null
        val keys = (if (raw is List<*>) raw else listOf(raw)).filter { it != null && it != "" }.map { it.toString() }
        if (keys.isEmpty()) null else LookupKeys(field, lookup, keys)
    }

    /** `<field>-label` + `<field>` (a page of the chosen options) beside a record's view / edit form. */
    @Suppress("UNCHECKED_CAST")
    fun withLookupData(answer: MutableMap<String, Any?>?, labelled: List<Pair<String, List<Pair<String, String>>>>): MutableMap<String, Any?>? {
        if (answer == null || labelled.isEmpty()) return answer
        val data = LinkedHashMap<String, Any?>()
        for ((field, options) in labelled) {
            if (options.isEmpty()) continue
            val label = options.joinToString(", ") { it.second }
            data["$field-label"] = label
            data[field] = linkedMapOf("searchSignature" to label, "pageSize" to options.size, "pageNumber" to 0, "totalElements" to options.size,
                "content" to options.map { linkedMapOf("value" to it.first, "label" to it.second) })
        }
        for (f in (answer["fragments"] as? List<*>).orEmpty().filterIsInstance<MutableMap<String, Any?>>()) {
            if (f["component"] != null || f["state"] is Map<*, *>) f["data"] = LinkedHashMap((f["data"] as? Map<String, Any?>).orEmpty()).apply { putAll(data) }
        }
        return answer
    }

    fun recordTitleOf(pack: OfflinePack, record: Row, key: String): String {
        val fields = pack.titleField?.let { listOf(it) + LABEL_FIELDS } ?: LABEL_FIELDS
        for (f in fields) (record[f] as? String)?.takeIf { it.isNotEmpty() }?.let { return it }
        return key
    }

    fun answerLookupSearch(fieldId: String, lookup: OfflineLookup, keyField: String, records: List<StoredRecord>, parameters: Row = emptyMap(), initiator: String? = null): MutableMap<String, Any?> {
        val rows = records.filter { !it.deleted }.map { it.record }
        val searchable = lookup.searchable ?: rows.flatMap { r -> r.filter { (k, v) -> !k.startsWith("_") && (v is String || v is Number) }.keys }.distinct()
        val result = OfflineSearch.search(rows, OfflineSearch.Query(
            searchText = parameters["searchText"] as? String ?: "",
            page = (parameters["page"] as? Number)?.toInt() ?: 0,
            size = (parameters["size"] as? Number)?.toInt() ?: 0,
        ), OfflineSearch.Spec(searchable = searchable))
        val content = result.rows.map { row -> val key = row[keyField]?.toString().orEmpty(); linkedMapOf("value" to key, "label" to labelOf(row, lookup, key)) }
        return increment(listOf(linkedMapOf(
            "targetComponentId" to initiator, "component" to null, "state" to null, "action" to REPLACE,
            "data" to mapOf(fieldId to linkedMapOf("content" to content, "pageNumber" to result.pageNumber, "pageSize" to result.pageSize, "totalElements" to result.total)),
        )))
    }

    // ── writes ─────────────────────────────────────────────────────────────────────────────

    private data class Rule(val condition: String, val fieldId: String?, val message: String?)

    private fun rulesOf(template: Any?): Pair<List<Rule>, List<String>> {
        val validations = ArrayList<Rule>()
        val required = ArrayList<String>()
        walk(template) { n ->
            (n["validations"] as? List<*>)?.forEach { v ->
                val m = v as? Map<*, *> ?: return@forEach
                val cond = m["condition"] as? String ?: return@forEach
                validations += Rule(cond, (m["fieldId"] ?: n["fieldId"]) as? String, m["message"] as? String)
            }
            if (n["type"] == "FormField" && n["required"] == true && n["fieldId"] is String) required += n["fieldId"] as String
        }
        return validations to required
    }

    /** The template's validations over [state] → field id → message (empty = valid). */
    fun validateLocally(template: Any?, state: Row, requiredText: String): Map<String, String> {
        val (validations, required) = rulesOf(template)
        val errors = LinkedHashMap<String, String>()
        val ctx = mapOf("state" to state, "data" to emptyMap<String, Any?>(), "appState" to emptyMap<String, Any?>(), "appData" to emptyMap<String, Any?>(), "component" to emptyMap<String, Any?>())
        for (v in validations) {
            if (v.condition.contains("\${")) continue
            val ok = try { Expressions.truthy(Expressions.evaluate(v.condition, ctx)) } catch (e: Exception) { continue }
            if (!ok) for (field in (v.fieldId ?: "_component").split(',')) {
                errors.putIfAbsent(field, v.message?.takeIf { !it.contains("\${") && it.isNotEmpty() } ?: requiredText)
            }
        }
        if (validations.isEmpty()) for (field in required) if (blank(state[field]) && field !in errors) errors[field] = requiredText
        return errors
    }

    sealed class Write {
        data class Ok(val change: LocalChanges.Change) : Write()
        data class Invalid(val fieldErrors: Map<String, String>) : Write()
    }

    private fun recordFromState(state: Row, known: Row?, template: Any?): Row {
        val formFields = HashSet<String>()
        walk(template) { n -> if (n["type"] == "FormField" && n["fieldId"] is String) formFields += n["fieldId"] as String }
        val out = LinkedHashMap(known.orEmpty())
        for ((k, v) in state) {
            if (k.startsWith("_")) continue
            if ((known != null && known.containsKey(k)) || k in formFields || (known == null && formFields.isEmpty())) out[k] = v
        }
        return out
    }

    fun changeForSave(pack: OfflinePack, stored: StoredRecord, state: Row, requiredText: String): Write {
        val errors = validateLocally(pack.edit, state, requiredText)
        if (errors.isNotEmpty()) return Write.Invalid(errors)
        val record = recordFromState(state, stored.record, pack.edit)
        return Write.Ok(LocalChanges.Change("update", stored.key, record, Merge.changedFieldsBetween(stored.base ?: stored.record, record)))
    }

    fun changeForCreate(pack: OfflinePack, state: Row, requiredText: String): Write {
        val errors = validateLocally(pack.create, state, requiredText)
        if (errors.isNotEmpty()) return Write.Invalid(errors)
        return Write.Ok(LocalChanges.Change("create", record = recordFromState(state, null, pack.create)))
    }

    fun answersOffline(pack: OfflinePack, actionId: String): Boolean {
        if (actionId == "" || actionId == "__load__" || actionId in pack.offlineActions) return true
        val field = lookupFieldOfAction(actionId)
        return field != null && lookupOf(pack, field) != null
    }
}
