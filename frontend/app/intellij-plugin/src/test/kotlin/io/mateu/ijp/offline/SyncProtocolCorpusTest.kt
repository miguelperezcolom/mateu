package io.mateu.ijp.offline

import junit.framework.TestCase

/**
 * The protocol scenario (conformance/offline/sync.json) from the CLIENT's side: every step's request is
 * made through [WireTransport] — which must send exactly the step's action, parameters and
 * Idempotency-Key — and the answer the Java reference wrote for it (`expect`) is played back as the
 * server's: the transport must read it as the protocol says (a manifest, a pack, a page, a push
 * outcome, a ticket; a 403 as forbidden; an error message as a refusal).
 */
class SyncProtocolCorpusTest : TestCase() {

    private class Script {
        var answer: () -> Row = { emptyMap() }
        val sent = ArrayList<FakeOfflineServer.Call>()
        fun call(actionId: String, parameters: Row, headers: Map<String, String>): Row {
            sent += FakeOfflineServer.Call(actionId, parameters, headers)
            return answer()
        }
    }

    private fun increment(key: String, data: Any?): Row = mapOf("fragments" to listOf(mapOf("data" to mapOf(key to data))))
    private fun refusal(text: String): Row = mapOf("messages" to listOf(mapOf("variant" to "error", "title" to null, "text" to text)), "fragments" to emptyList<Any>())

    @Suppress("UNCHECKED_CAST")
    fun testEveryStepIsSentAndReadAsTheProtocolSays() {
        val corpus = readJson("conformance/offline/sync.json")
        val steps = corpus["scenario"] as List<Map<String, Any?>>
        assertTrue(steps.size > 20)
        val failures = ArrayList<String>()
        var checked = 0
        for (step in steps) {
            val name = step["name"].toString()
            val action = step["action"].toString()
            val params = step["parameters"] as Row? ?: emptyMap()
            val expect = step["expect"] as Row
            if (step["keysOnly"] == true || step["member"] != null) continue
            val script = Script()
            val key = action.replace('-', '_')
            script.answer = {
                when {
                    expect["status"] == 401 -> throw TransportException(401, "HTTP 401")
                    expect["status"] == 403 -> throw TransportException(403, "HTTP 403")
                    expect.containsKey("error") -> refusal(expect["error"].toString())
                    else -> increment(key, expect)
                }
            }
            val transport = WireTransport(script::call)
            val outcome: Any? = try {
                when (action) {
                    "_offline-manifest" -> transport.manifest()
                    "_offline-pack" -> transport.pack(params["route"].toString())
                    "_offline-pull" -> transport.pull(params["dataset"].toString(), params["cursor"]?.toString(), (params["limit"] as Number?)?.toInt() ?: 500)
                    "_offline-push" -> {
                        val c = params["change"] as Row
                        transport.push(params["dataset"].toString(), WireChange(c["key"].toString(), c["op"].toString(), c["record"] as Row?, c["changedFields"] as Row?, c["baseVersion"], c["madeAt"].toString(), c["changeId"].toString()), step["idempotencyKey"].toString())
                    }
                    "_offline-upload-ticket" -> transport.uploadTicket(params["dataset"].toString(), params["field"].toString(), (params["count"] as Number).toInt())
                    else -> { failures += "$name: unknown action $action"; continue }
                }
            } catch (e: TransportException) {
                e
            }
            // what went out
            val sent = script.sent.singleOrNull()
            if (sent == null || sent.actionId != action) { failures += "$name: sent ${script.sent}"; continue }
            for ((k, v) in params) if (!Merge.sameValue(sent.parameters[k], v)) failures += "$name: parameter $k sent ${sent.parameters[k]}, corpus $v"
            if (action == "_offline-push" && sent.headers[WireTransport.IDEMPOTENCY_HEADER] != step["idempotencyKey"]) failures += "$name: Idempotency-Key ${sent.headers}"
            // how it was read
            val problem: String? = when {
                expect["status"] == 401 -> if (outcome is TransportException && Failures.classify(outcome).kind == "unauthorized") null else "401 read as $outcome"
                expect["status"] == 403 -> if (outcome is TransportException && Failures.classify(outcome).kind == "forbidden") null else "403 read as $outcome"
                expect.containsKey("error") -> when {
                    action == "_offline-upload-ticket" -> if (outcome is TransportException && outcome.fileRefusal == expect["error"]) null else "file refusal read as $outcome"
                    action == "_offline-push" -> if (outcome is PushResult.Rejected && outcome.message == expect["error"]) null else "refusal read as $outcome"
                    else -> if (outcome is TransportException && outcome.message.orEmpty().contains(expect["error"].toString())) null else "error read as $outcome"
                }
                action == "_offline-manifest" -> (outcome as OfflineManifest).let { m ->
                    val names = (expect["datasets"] as List<Row>).map { it["name"] }
                    if (m.datasets.map { it.name } != names) "datasets ${m.datasets.map { it.name }}"
                    else if (m.datasets.first().versionField != (expect["datasets"] as List<Row>).first()["versionField"]) "versionField"
                    else if (m.routes.size != (expect["routes"] as List<*>).size) "routes" else null
                }
                action == "_offline-pull" -> (outcome as PullPage).let { p ->
                    if (p.upserts.size != (expect["upserts"] as List<*>).size || p.resetRequired != (expect["resetRequired"] == true) ||
                        p.more != (expect["more"] == true) || p.versionField != expect["versionField"]
                    ) "page read as $p" else null
                }
                action == "_offline-push" -> when (val r = outcome) {
                    is PushResult.Accepted -> if (expect["result"] == "accepted" && Merge.sameValue(r.newVersion, expect["newVersion"]) && Merge.sameValue(r.stored, expect["stored"])) null else "accepted read as $r"
                    is PushResult.Rejected -> if (expect["result"] == "rejected" && r.message == expect["message"] && Merge.sameValue(r.fieldErrors, expect["fieldErrors"])) null else "rejected read as $r"
                    is PushResult.Conflict -> if (expect["result"] == "conflict" && Merge.sameValue(r.current, expect["current"]) && Merge.sameValue(r.currentVersion, expect["currentVersion"])) null else "conflict read as $r"
                    else -> "push read as $r"
                }
                action == "_offline-upload-ticket" -> (outcome as UploadTicket).let { t ->
                    if (t.uploadUrl != expect["uploadUrl"] || t.maxBytes != (expect["maxBytes"] as Number?)?.toLong() || t.direct != (expect["direct"] == true)) "ticket read as $t" else null
                }
                else -> null
            }
            problem?.let { failures += "$name: $it" }
            checked++
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
        assertTrue("checked only $checked steps", checked >= 20)
    }
}
