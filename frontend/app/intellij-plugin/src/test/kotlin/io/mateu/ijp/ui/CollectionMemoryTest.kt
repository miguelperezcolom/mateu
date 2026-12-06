package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import junit.framework.TestCase

class CollectionMemoryTest : TestCase() {

    private val mapper = ObjectMapper()
    private fun page(vararg ids: String, routes: List<String?>? = null, pageNo: Int = 0, size: Int = 10, total: Long? = ids.size.toLong()) =
        Sideways.RememberedPage(ids.toList(), routes, null, pageNo, size, total)

    fun testTheKeyLeavesDefaultsOutAndReadsTheFilters() {
        val a = CollectionMemory.keyOf("/orders/", "crud", mapOf("page" to 0, "searchText" to "", "sort" to emptyList<Any>()))
        val b = CollectionMemory.keyOf("orders", "crud", emptyMap())
        assertEquals(a, b)
        val c = CollectionMemory.keyOf("/orders", "crud", mapOf("page" to 2, "status" to "OPEN"), listOf("status"))
        assertTrue(c.contains("page=2") && c.contains("status=OPEN"))
        assertFalse(c == CollectionMemory.keyOf("/orders", "crud", mapOf("page" to 2), listOf("status")))
        // a key outside the query (a record field in the state) does not make another collection
        assertEquals(b, CollectionMemory.keyOf("/orders", "crud", mapOf("name" to "x")))
        assertFalse(b == CollectionMemory.keyOf("/orders", "other", emptyMap()))
    }

    fun testAReturnIsHandedOutOnceAndOnlyWhenTheRecordReplacedTheCollection() {
        val m = CollectionMemory()
        m.remember("k", page("1", "2"), "2", "/o/2", 120, inPlace = true, fetcher = null)
        assertEquals(CollectionMemory.Return(120, "2"), m.takeReturn("k"))
        assertNull(m.takeReturn("k"))
        m.remember("t", page("1", "2"), "1", "/o/1", 0, inPlace = false, fetcher = null)
        assertNull("a listing that stayed in its tab never left", m.takeReturn("t"))
        assertNull(m.takeReturn("unknown"))
    }

    fun testARecordOpenedByRouteGetsSidewaysAndADeepLinkGetsNothing() {
        val m = CollectionMemory()
        assertNull("cold deep link", m.forRecord("/o/2"))
        m.remember("k", page("1", "2", "3", routes = listOf("/o/1", "/o/2", "/o/3")), "2", "o/2", 0, false, null)
        val (_, s) = m.forRecord("/o/2")!!
        assertEquals(Sideways.Step.Route("/o/1", null), s.prev)
        assertEquals(Sideways.Step.Route("/o/3", null), s.next)
        assertNull("a sibling not reached from the collection", m.forRecord("/o/3"))
    }

    fun testSteppingSidewaysKeepsTheRecordReachedAndMovesTheOpenedRow() {
        val m = CollectionMemory()
        val e = m.remember("k", page("1", "2", "3", routes = listOf("/o/1", "/o/2", "/o/3")), "2", "/o/2", 0, true, null)
        m.stepped(e, "/o/3")
        assertNotNull(m.forRecord("/o/3"))
        assertEquals("3", e.openedId)
        assertEquals(CollectionMemory.Return(0, "3"), m.takeReturn("k"))
        val next = Sideways.RememberedPage(listOf("4", "5"), listOf("/o/4", "/o/5"), null, 1, 3, 5)
        m.stepped(e, "/o/4", next)
        assertEquals(1, m.forRecord("/o/4")!!.first.page.page)
    }

    fun testARecordOpenedByActionIsClaimedByTheFirstMatchingRecordPage() {
        val m = CollectionMemory()
        m.remember("k", page("3", "4", "5", size = 3, total = 9), "4", null, 0, false, null)
        assertNull("the listing's own page holds no id", m.forRecord("/products"))
        val (entry, s) = m.forRecord("/products/4")!!
        assertEquals(Sideways.Step.Route("/products/3", null), s.prev)
        assertEquals("4", entry.openedId)
        // claimed: a later record that was not reached shows nothing
        assertNotNull(m.forRecord("/products/4"))
        assertNull(m.forRecord("/products/5"))
    }

    fun testANewerOpenEndsAnOlderWaitForARecord() {
        val m = CollectionMemory()
        m.remember("a", page("1", "2"), "1", null, 0, false, null)
        m.remember("b", page("x", "y", routes = listOf("/p/x", "/p/y")), "x", "/p/x", 0, false, null)
        assertNull(m.forRecord("/things/1"))
    }

    fun testTheMemoryIsBounded() {
        val m = CollectionMemory(capacity = 2)
        for (k in listOf("a", "b", "c")) m.remember(k, page("1"), "1", "/$k/1", 0, true, null)
        assertNull(m.takeReturn("a"))
        assertNotNull(m.takeReturn("c"))
    }

    fun testRowIdsLabelsAndRoutes() {
        val rows = listOf(
            mapper.readTree("""{"id":7,"name":"Seven"}"""),
            mapper.readTree("""{"code":{"value":"A-1"},"name":"Ay"}"""),
            mapper.readTree("""{"name":"None"}"""),
        )
        val f = CollectionMemory.fetchedOf(rows, "code", "name", { r -> r.path("name").asText() }, 30)
        assertEquals(listOf("7", "A-1", ""), f.ids)
        assertEquals(listOf("Seven", "Ay", "None"), f.labels)
        assertEquals(listOf<String?>("Seven", "Ay", "None"), f.routes)
        assertEquals(30L, f.total)
        assertNull(CollectionMemory.fetchedOf(rows, null, null, null, null).routes)
    }

    fun testTheSearchAnswerOfAListing() {
        val answer = mapper.readTree(
            """{"fragments":[{"data":{}},{"data":{"orders":{"page":{"content":[{"id":1},{"id":2}],"totalElements":12}}}}]}""",
        )
        val (rows, total) = CollectionMemory.searchAnswerOf(answer, "orders")!!
        assertEquals(2, rows.size)
        assertEquals(12L, total)
        assertNull(CollectionMemory.searchAnswerOf(mapper.readTree("""{"fragments":[]}"""), "orders"))
    }

    fun testReturnRowAndScroll() {
        val ids = listOf("a", "b", "c")
        assertEquals(2, CollectionReturn.viewRowOf(3, "c") { ids[it] })
        assertEquals(-1, CollectionReturn.viewRowOf(3, "z") { ids[it] })
        assertEquals(-1, CollectionReturn.viewRowOf(3, null) { ids[it] })
        assertEquals(100, CollectionReturn.clampedScroll(500, 400, 300))
        assertEquals(0, CollectionReturn.clampedScroll(50, 100, 300))
    }

    fun testAutomaticArrowsApplyOnlyToARoutedRecordsOwnHeader() {
        assertTrue(AutoPeerNav.applies(false, 0, 1, island = false, embedded = false))
        assertFalse("declared wins", AutoPeerNav.applies(true, 0, 1, false, false))
        assertFalse(AutoPeerNav.applies(false, 1, 1, false, false))
        assertFalse(AutoPeerNav.applies(false, 0, 2, false, false))
        assertFalse(AutoPeerNav.applies(false, 0, 1, true, false))
        assertFalse(AutoPeerNav.applies(false, 0, 1, false, true))
        assertEquals("‹ Order 1", AutoPeerNav.textOf(Sideways.Step.Route("/o/1", "Order 1"), true))
        assertEquals("Next ›", AutoPeerNav.textOf(Sideways.Step.Page(1, Sideways.Pick.FIRST), false))
        assertEquals("Next record: Order 3", AutoPeerNav.accessibleNameOf(Sideways.Step.Route("/o/3", "Order 3"), false))
        assertEquals("Previous record", AutoPeerNav.accessibleNameOf(Sideways.Step.Page(0, Sideways.Pick.LAST), true))
    }
}
