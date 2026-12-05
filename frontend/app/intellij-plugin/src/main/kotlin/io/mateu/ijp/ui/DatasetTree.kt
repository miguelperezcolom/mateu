package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode

/**
 * A listing's rows as a dataset to navigate — flat or hierarchical, the same contract: rows, each
 * with its optional `children` (a collection-detail page's `list` slot). The same rules as the web's
 * libs/mateu `infra/ui/tree/datasetTree.ts` and React Native's `core/datasetTree.ts`: where the
 * listing's own rows are in a page's data, and which row is the selected one.
 *
 * Side-effect-free, unit-tested by DatasetTreeTest.
 */
object DatasetTree {

    /** The listing's own envelope in a page's data (`data[<listing id>]` carrying a `page`), else
     *  the crud's (`data.crud`), else the data as it came. */
    fun ownListing(data: JsonNode, listingId: String): JsonNode {
        for (key in listOf(listingId, "crud")) {
            if (key.isBlank()) continue
            val own = data.path(key)
            if (own.isObject && own.has("page")) return own
        }
        return data
    }

    /** The rows of an envelope (`page.content`), of a page (`content`), or of a bare array. */
    fun rowsOf(envelope: JsonNode): List<JsonNode> {
        val page = envelope.path("page").takeIf { it.isObject } ?: envelope
        val content = page.path("content")
        return when {
            content.isArray -> content.toList()
            page.isArray -> page.toList()
            else -> emptyList()
        }
    }

    /**
     * Whether a row is the selected one: its id is the page's `_selectedId` (a collection-detail
     * page re-renders with it), else — rows opened by `rowRoute` — its route is the route on screen.
     */
    fun isSelected(row: JsonNode?, selectedId: String?, rowRoute: String?, currentRoute: String?): Boolean {
        if (row == null || !row.isObject || row.has("__mateuGroup")) return false
        if (!selectedId.isNullOrBlank()) {
            val id = row.path("id")
            return !id.isMissingNode && !id.isNull && id.asText() == selectedId
        }
        if (rowRoute.isNullOrBlank() || currentRoute.isNullOrBlank()) return false
        val route = RowOpen.routeOf(rowRoute, row)?.let(::trimRoute) ?: return false
        val current = trimRoute(currentRoute)
        return route.isNotEmpty() && (current == route || current.endsWith("/$route"))
    }

    /** The path (top-level row first) to the first row that matches, or empty. */
    fun pathTo(rows: List<JsonNode>, matches: (JsonNode) -> Boolean): List<JsonNode> {
        for (row in rows) {
            if (matches(row)) return listOf(row)
            val children = row.path("children")
            if (children.isArray) {
                val below = pathTo(children.toList(), matches)
                if (below.isNotEmpty()) return listOf(row) + below
            }
        }
        return emptyList()
    }

    private fun trimRoute(r: String): String = r.substringBefore('?').trim('/')
}
