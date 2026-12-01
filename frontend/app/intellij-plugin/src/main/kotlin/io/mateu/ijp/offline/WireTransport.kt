package io.mateu.ijp.offline

/**
 * The transport over the wire of protocol.md §2 — port of `wireTransport.ts`: the reserved app-level
 * actions `_offline-manifest`, `_offline-pack`, `_offline-pull`, `_offline-push`, `_offline-upload-ticket`
 * on the ordinary sync endpoint, each answering in the FIRST fragment's `data` under its key.
 *
 * [call] is the one request the plugin already makes (MateuApiClient, with its credentials), answering the
 * UIIncrement as a map. The servers' admission refusal ("Too many pending requests") is thrown as a 503
 * (not now: wait); any other error message on a push is a refusal of the change.
 */
class WireTransport(
    private val call: (actionId: String, parameters: Row, headers: Map<String, String>) -> Row,
    private val sendAction: ((action: Row, headers: Map<String, String>) -> Row)? = null,
) : SyncTransport {

    companion object {
        const val IDEMPOTENCY_HEADER = "Idempotency-Key"
        const val SERVER_BUSY_TITLE = "Too many pending requests"

        private fun messagesOf(increment: Row?): List<Row> = increment?.get("messages").asRows()

        fun isServerBusy(increment: Row?) = messagesOf(increment).any { it["variant"] == "error" && it["title"] == SERVER_BUSY_TITLE }

        /** The text of an error answer, or null. */
        fun refusalOf(increment: Row?): String? {
            val error = messagesOf(increment).find { it["variant"] == "error" } ?: return null
            return listOf(error["title"], error["text"]).filterIsInstance<String>().filter { it.isNotEmpty() }.joinToString(": ")
        }

        /** `data[key]` of the first fragment that carries it (null-valued counts as carried). */
        fun dataOf(increment: Row?, key: String): Pair<Boolean, Any?> {
            for (f in increment?.get("fragments").asRows()) {
                val data = f["data"].asRow() ?: continue
                if (data.containsKey(key)) return true to data[key]
            }
            return false to null
        }

        private fun busy() = TransportException(503, SERVER_BUSY_TITLE)
        private fun malformed(actionId: String, increment: Row?) = TransportException(502, "$actionId: ${refusalOf(increment) ?: "no data"}")
    }

    private fun read(actionId: String, key: String, parameters: Row, headers: Map<String, String> = emptyMap()): Row {
        val increment = call(actionId, parameters, headers)
        if (isServerBusy(increment)) throw busy()
        val (found, data) = dataOf(increment, key)
        if (!found || data !is Map<*, *>) throw malformed(actionId, increment)
        return data.asRow()!!
    }

    fun manifest(): OfflineManifest = OfflineManifest.of(read("_offline-manifest", "_offline_manifest", emptyMap()))

    fun pack(route: String): OfflinePack = OfflinePack(read("_offline-pack", "_offline_pack", mapOf("route" to route)))

    override fun pull(dataset: String, cursor: String?, limit: Int): PullPage =
        PullPage.of(read("_offline-pull", "_offline_pull", linkedMapOf("dataset" to dataset, "cursor" to cursor, "limit" to limit)))

    override fun push(dataset: String, change: WireChange, idempotencyKey: String): PushResult {
        val increment = call("_offline-push", linkedMapOf("dataset" to dataset, "change" to change.toMap()), mapOf(IDEMPOTENCY_HEADER to idempotencyKey))
        if (isServerBusy(increment)) throw busy()
        val (found, data) = dataOf(increment, "_offline_push")
        if (found && data is Map<*, *>) return PushResult.of(data.asRow()!!)
        refusalOf(increment)?.let { return PushResult.Rejected(it, null) }
        throw malformed("_offline-push", increment)
    }

    override fun uploadTicket(dataset: String, field: String, count: Int): UploadTicket {
        val increment = call("_offline-upload-ticket", linkedMapOf("dataset" to dataset, "field" to field, "count" to count), emptyMap())
        if (isServerBusy(increment)) throw busy()
        val (found, data) = dataOf(increment, "_offline_upload_ticket")
        if (found && data is Map<*, *>) return UploadTicket.of(data.asRow()!!)
        // "Files cannot be uploaded here." (no store takes the field): a refusal of the file, never of the dataset
        refusalOf(increment)?.let { throw TransportException(404, it, fileRefusal = it) }
        throw malformed("_offline-upload-ticket", increment)
    }

    override fun action(action: Row, idempotencyKey: String): ActionOutcome {
        val send = sendAction ?: return ActionOutcome(false, null)
        val increment = send(action, mapOf(IDEMPOTENCY_HEADER to idempotencyKey))
        if (isServerBusy(increment)) throw busy()
        val refusal = refusalOf(increment)
        return if (refusal != null) ActionOutcome(false, refusal) else ActionOutcome(true, null)
    }
}
