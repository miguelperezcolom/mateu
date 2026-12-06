package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import junit.framework.TestCase

class TrailCrumbsTest : TestCase() {

    private val mapper = ObjectMapper()

    private val trail = mapper.readTree(
        """[{"route":"/customers","label":"Customers","kind":"collection"},
            {"route":"/customers/acme","kind":"record"},
            {"route":"/customers/acme/orders","label":"Orders","kind":"collection"}]""",
    )

    fun testTheMenuPathReplacesTheFirstLevelWhenTheMenuHoldsItsRoute() {
        val menu = mapper.readTree(
            """[{"label":"Home","route":"/"},
                {"label":"Sales","submenus":[{"label":"All customers","route":"/customers/"}]}]""",
        )
        val crumbs = TrailCrumbs.withMenuPrefix(TrailCrumbs.crumbsOf(trail, "Orders") { null }, menu)
        assertEquals(
            listOf(
                TrailCrumbs.Crumb("Sales"),
                TrailCrumbs.Crumb("All customers", "/customers"),
                TrailCrumbs.Crumb("acme", "/customers/acme"),
                TrailCrumbs.Crumb("Orders"),
            ),
            crumbs,
        )
    }

    fun testAMenuWithoutTheRouteLeavesTheTrailAsItIs() {
        val menu = mapper.readTree("""[{"label":"Other","route":"/other"}]""")
        val crumbs = TrailCrumbs.crumbsOf(trail, null) { null }
        assertEquals(crumbs, TrailCrumbs.withMenuPrefix(crumbs, menu))
        assertEquals(crumbs, TrailCrumbs.withMenuPrefix(crumbs, null))
    }

    fun testATitleSeenOnTheWayDownNamesTheLevelLater() {
        val seen = TrailCrumbs.Seen()
        seen.note("/customers/acme?tab=1", "ACME Corp")
        seen.note("/customers/x", "  ")
        val crumbs = TrailCrumbs.crumbsOf(trail, null) { seen.titleOf(it) }
        assertEquals("ACME Corp", crumbs[1].text)
        assertNull(seen.titleOf("/customers/x"))
    }
}
