package io.mateu.ijp.offline

/**
 * A versioned server speaking protocol.md §2 at the UIIncrement level (what [WireTransport] reads): one
 * BOTH dataset with a version field, idempotency by key, switches for "offline" (a connection failure),
 * "busy" (the admission refusal) and a refused dataset (403).
 */
class FakeOfflineServer {
    data class Call(val actionId: String, val parameters: Row, val headers: Map<String, String>)

    val records = LinkedHashMap<String, LinkedHashMap<String, Any?>>()
    val calls = ArrayList<Call>()
    val idempotency = HashMap<String, Row>()
    var offline = false
    var busy = false
    var forbidden = HashSet<String>()
    /** every push is answered 403 */
    var refusePush = false
    var datasets: List<Row> = listOf(
        linkedMapOf("name" to "jobs", "direction" to "both", "key" to "id", "conflicts" to "ask", "versionField" to "version", "canCreateOffline" to true),
    )
    var routes: List<Row> = listOf(linkedMapOf("route" to "/jobs", "dataset" to "jobs"))
    var pack: Row = linkedMapOf("route" to "/jobs", "dataset" to "jobs", "templateId" to "__T__", "list" to linkedMapOf("fragments" to emptyList<Any>()))
    var uploads = 0
    /** rejects a create/update whose title is blank */
    var validateTitle = true

    fun put(id: String, title: String, version: Int = 1, extra: Row = emptyMap()) {
        records[id] = linkedMapOf<String, Any?>("id" to id, "title" to title, "version" to version).apply { putAll(extra) }
    }

    private fun answer(key: String, data: Any?): Row = linkedMapOf("messages" to emptyList<Any>(), "fragments" to listOf(linkedMapOf("data" to mapOf(key to data))))

    private fun error(text: String, title: String? = null): Row = linkedMapOf("messages" to listOf(linkedMapOf("variant" to "error", "title" to title, "text" to text)), "fragments" to emptyList<Any>())

    @Suppress("UNCHECKED_CAST")
    fun call(actionId: String, parameters: Row, headers: Map<String, String>): Row {
        if (offline) throw java.net.ConnectException("Connection refused")
        calls += Call(actionId, parameters, headers)
        if (busy) return error("", WireTransport.SERVER_BUSY_TITLE)
        val dataset = parameters["dataset"]?.toString()
        if (dataset != null && dataset in forbidden) throw TransportException(403, "HTTP 403")
        if (refusePush && actionId == "_offline-push") throw TransportException(403, "HTTP 403")
        return when (actionId) {
            "_offline-manifest" -> answer("_offline_manifest", linkedMapOf("datasets" to datasets, "routes" to routes))
            "_offline-pack" -> answer("_offline_pack", pack)
            "_offline-pull" -> answer("_offline_pull", linkedMapOf(
                "upserts" to records.values.map { LinkedHashMap(it) }, "deletedKeys" to emptyList<String>(),
                "nextCursor" to "c${records.hashCode()}", "more" to false, "resetRequired" to true, "versionField" to "version",
            ))
            "_offline-push" -> {
                val key = headers[WireTransport.IDEMPOTENCY_HEADER] ?: throw IllegalStateException("a push without an Idempotency-Key")
                idempotency[key]?.let { return answer("_offline_push", it) }
                val result = push(parameters["change"] as Row)
                if (result["result"] != "rejected" || result["fieldErrors"] == null) idempotency[key] = result
                answer("_offline_push", result)
            }
            "_offline-upload-ticket" -> answer("_offline_upload_ticket", linkedMapOf("uploadUrl" to "/mateu/v3/upload", "ticket" to "t", "maxBytes" to 100, "accept" to "", "direct" to false))
            // an ordinary @Action(offline = QUEUE) of the app (sent again by the sync)
            "approve" -> linkedMapOf("messages" to emptyList<Any>(), "fragments" to emptyList<Any>())
            else -> error("Not found.")
        }
    }

    @Suppress("UNCHECKED_CAST")
    private fun push(change: Row): Row {
        val key = change["key"].toString()
        val stored = records[key]
        return when (change["op"]) {
            "create" -> {
                if (stored != null) return linkedMapOf("result" to "rejected", "message" to "A record with this key already exists.")
                val r = LinkedHashMap(change["record"] as Row)
                if (validateTitle && (r["title"] as? String).isNullOrBlank()) return linkedMapOf("result" to "rejected", "message" to "There are validation errors", "fieldErrors" to mapOf("title" to "Required"))
                r["version"] = 0
                records[key] = r
                linkedMapOf("result" to "accepted", "newVersion" to 0, "stored" to LinkedHashMap(r))
            }
            "update" -> {
                if (stored == null) return linkedMapOf("result" to "rejected", "message" to "This record no longer exists.")
                val base = (change["baseVersion"] as? Number)?.toInt()
                val version = (stored["version"] as Number).toInt()
                if (base != null && base < version) return linkedMapOf("result" to "conflict", "current" to LinkedHashMap(stored), "currentVersion" to version)
                stored.putAll(change["changedFields"] as Row? ?: emptyMap())
                stored["version"] = version + 1
                linkedMapOf("result" to "accepted", "newVersion" to version + 1, "stored" to LinkedHashMap(stored))
            }
            else -> { records.remove(key); linkedMapOf("result" to "accepted", "newVersion" to null) }
        }
    }
}
