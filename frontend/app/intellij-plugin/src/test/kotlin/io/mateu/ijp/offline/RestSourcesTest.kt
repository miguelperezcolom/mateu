package io.mateu.ijp.offline

import junit.framework.TestCase

/** YAML pages offline (protocol.md §7): a dataset's REST source calls answered from the copy. */
class RestSourcesTest : TestCase() {
    private val parts = OfflineDataset("parts", "both", rest = RestBinding("parts", "part", "part-create", "part-update", "part-delete", listOf("code", "name")))
    private val store = InMemoryOfflineStore().apply {
        putRecord(StoredRecord("parts", "p1", mapOf("id" to "p1", "code" to "A-1", "name" to "Pump seal", "stock" to 4), mapOf("id" to "p1")))
        putRecord(StoredRecord("parts", "p2", mapOf("id" to "p2", "code" to "B-7", "name" to "Valve", "stock" to 0), mapOf("id" to "p2")))
    }
    private var seq = 0
    private val ports = LocalChanges.Ports(store, { "k${++seq}" }, { 1L })
    private val offline = { true }
    private fun down(): Any? = throw java.net.ConnectException("down")

    fun testTemplateVariablesAndQuery() {
        assertEquals(listOf("searchText", "stock_from", "category"), RestSources.templateVariables("/api/parts?q=\${state.searchText}&min=\${state?.stock_from}", "{\"c\": \"\${state['category']}\"}"))
        val q = RestSources.queryOf(RestSources.Call("parts", "GET", mapOf("searchText" to "seal", "stock_from" to 1, "page" to 0, "size" to 10), urlTemplate = "/x?q=\${state.searchText}&s=\${state.stock_from}"))
        assertEquals("seal", q.searchText)
        assertEquals(listOf(OfflineSearch.Criterion("stock", "gte", listOf(1))), q.criteria)
    }

    @Suppress("UNCHECKED_CAST")
    fun testAListIsAnsweredInTheEndpointsShape() {
        val call = RestSources.Call("parts", "GET", mapOf("searchText" to "valve", "page" to 0, "size" to 10), itemsPath = "content", totalPath = "page.totalElements", urlTemplate = "/api/parts?q=\${state.searchText}")
        val out = RestSources.intercept(ports, listOf(parts), offline, call, ::down) as Map<String, Any?>
        assertEquals(listOf("p2"), (out["content"] as List<Row>).map { it["id"] })
        assertEquals(1, (out["page"] as Map<String, Any?>)["totalElements"])
    }

    @Suppress("UNCHECKED_CAST")
    fun testWritesBecomeChangesAndAnUnboundSourceGoesOnline() {
        val created = RestSources.intercept(ports, listOf(parts), offline, RestSources.Call("part-create", "POST", mapOf("code" to "C-3", "name" to "Gasket")), ::down) as Map<String, Any?>
        assertEquals("k1", created["id"])
        RestSources.intercept(ports, listOf(parts), offline, RestSources.Call("part-update", "PUT", mapOf("id" to "p1", "stock" to 9)), ::down)
        RestSources.intercept(ports, listOf(parts), offline, RestSources.Call("part-delete", "DELETE", mapOf("id" to "p2")), ::down)
        assertEquals(listOf("create", "update", "delete"), store.readLog().map { it.op })
        assertEquals(9, store.getRecord("parts", "p1")!!.record["stock"])
        // online and failing as a connection failure → answered here; a 4xx is the endpoint's answer
        assertEquals("Pump seal", (RestSources.intercept(ports, listOf(parts), { false }, RestSources.Call("part", "GET", mapOf("id" to "p1")), ::down) as Map<String, Any?>)["name"])
        try {
            RestSources.intercept(ports, listOf(parts), { false }, RestSources.Call("part", "GET", mapOf("id" to "zz")), { throw RuntimeException("HTTP 404") })
            fail("a refusal is rethrown")
        } catch (e: RuntimeException) { assertEquals("HTTP 404", e.message) }
        assertEquals("online", RestSources.intercept(ports, listOf(parts), offline, RestSources.Call("weather", "GET", emptyMap()), online = { "online" }))
    }
}
