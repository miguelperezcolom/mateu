package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode

/**
 * What the desktop remembers of a collection a row was opened from (navigation in depth §5/§6), in
 * memory, per app session ([io.mateu.ijp.state.AppSession.collections]) — the plugin's counterpart
 * of the web's sessionStorage.
 *
 * - **Back**: the scroll position and the id of the row opened. When the same collection (same key:
 *   route + listing id + its query state) is drawn again and its rows are in, the listing restores
 *   the scroll once and selects + focuses that row ([takeReturn], consumed once per return). Only a
 *   collection the record REPLACED waits for a return — a listing that stays in its own tab while
 *   the record opens in another never left.
 * - **Sideways**: the page on screen ([Sideways.RememberedPage]) and how to ask the collection's own
 *   search for another page ([PageFetcher]). A record page with no declared peer navigation asks
 *   [forRecord] for its automatic previous / next — only when it was REACHED from the collection
 *   (opened from it, or through these arrows); a record opened by the `view` action is claimed by
 *   the first record page shown after it whose route holds one of the remembered ids. A cold deep
 *   link finds nothing (decision 4).
 *
 * Side-effect-free (no Swing), unit-tested by CollectionMemoryTest.
 */
class CollectionMemory(private val capacity: Int = 50) {

    /**
     * Runs the collection's own search for [page] (off the EDT) — with [searchText] in place of the
     * one the collection was searched with when given (the level switcher's search, §7); null when
     * it fails.
     */
    fun interface PageFetcher {
        fun fetch(page: Int, searchText: String?): Sideways.FetchedPage?
    }

    class Entry internal constructor(
        val key: String,
        page: Sideways.RememberedPage,
        val fetcher: PageFetcher?,
    ) {
        var page: Sideways.RememberedPage = page
            internal set
        var scrollY: Int = 0
            internal set
        var openedId: String? = null
            internal set
        /** The record replaced the collection: its next drawing is a return. */
        internal var returnPending = false
        /** A row opened by action: the next matching record page claims this entry. */
        internal var awaitingRecord = false
        /** The record routes reached from this collection (normalized). */
        internal val reached = LinkedHashSet<String>()
    }

    /** What a return restores. */
    data class Return(val scrollY: Int, val openedId: String?)

    private val entries = LinkedHashMap<String, Entry>()

    /**
     * A row was opened from the collection [key]. [openedRoute] is the record's route when the row
     * opens by route (null when it opens by action — then the next record page claims it).
     * [inPlace]: the record replaces the collection in its own view.
     */
    @Synchronized
    fun remember(
        key: String,
        page: Sideways.RememberedPage,
        openedId: String?,
        openedRoute: String?,
        scrollY: Int,
        inPlace: Boolean,
        fetcher: PageFetcher?,
    ): Entry {
        // a newer open settles any older wait for a record
        entries.values.forEach { it.awaitingRecord = false }
        val entry = Entry(key, page, fetcher)
        entry.scrollY = scrollY
        entry.openedId = openedId
        entry.returnPending = inPlace
        if (openedRoute.isNullOrBlank()) entry.awaitingRecord = true
        else entry.reached += Sideways.normalizeRoute(openedRoute)
        entries.remove(key)
        entries[key] = entry
        while (entries.size > capacity) entries.remove(entries.keys.first())
        return entry
    }

    /** The return awaiting the collection [key] — handed out ONCE. */
    @Synchronized
    fun takeReturn(key: String): Return? {
        val entry = entries[key] ?: return null
        if (!entry.returnPending) return null
        entry.returnPending = false
        return Return(entry.scrollY, entry.openedId)
    }

    /** The collection this record page ([route], mount-relative) was reached from, and its sideways. */
    @Synchronized
    fun forRecord(route: String): Pair<Entry, Sideways.Result>? {
        if (route.isBlank()) return null
        val here = Sideways.normalizeRoute(route)
        for (entry in entries.values.reversed()) {
            if (here in entry.reached) return entry to Sideways.sidewaysOf(entry.page, route)
            if (entry.awaitingRecord && Sideways.indexOf(entry.page, route) != null) {
                entry.awaitingRecord = false
                entry.reached += here
                entry.openedId = idAt(entry, route)
                return entry to Sideways.sidewaysOf(entry.page, route)
            }
        }
        return null
    }

    /**
     * The collection a record [route] was already reached from (opened from it, through the arrows
     * or the level switcher), without claiming anything — the level switcher's siblings of an
     * ancestor level.
     */
    @Synchronized
    fun collectionOf(route: String): Entry? {
        if (route.isBlank()) return null
        val here = Sideways.normalizeRoute(route)
        return entries.values.reversed().firstOrNull { here in it.reached }
    }

    /** A sideways step landed on [route] (on [page] after crossing a page edge). */
    @Synchronized
    fun stepped(entry: Entry, route: String, page: Sideways.RememberedPage? = null) {
        if (page != null) entry.page = page
        entry.reached += Sideways.normalizeRoute(route)
        entry.openedId = idAt(entry, route) ?: entry.openedId
    }

    private fun idAt(entry: Entry, route: String): String? =
        Sideways.indexOf(entry.page, route)?.let { entry.page.ids.getOrNull(it) }

    @Synchronized
    fun clear() = entries.clear()

    companion object {
        /** The query keys every listing has besides its own filters. */
        private val QUERY_KEYS = listOf("searchText", "page", "sort")

        /**
         * A collection's identity: its route, its listing id and its query (search, page, sort and
         * its filters, a range's `_from` / `_to` too). Unset and default values (blank, empty, page
         * 0) are left out, so "never touched" and "set back to the default" are the same collection.
         */
        fun keyOf(route: String, listingId: String, state: Map<String, Any?>, filterIds: Collection<String> = emptyList()): String {
            val keys = (QUERY_KEYS + filterIds.flatMap { listOf(it, "${it}_from", "${it}_to") }).distinct().sorted()
            val query = keys.mapNotNull { k ->
                val text = valueText(state[k]) ?: return@mapNotNull null
                if (k == "page" && (text == "0" || text == "0.0")) null else "$k=$text"
            }
            return Sideways.normalizeRoute(route) + "#" + listingId + "?" + query.joinToString("&")
        }

        private fun valueText(v: Any?): String? = when (v) {
            null -> null
            is JsonNode -> if (v.isNull || v.isMissingNode || (v.isContainerNode && v.isEmpty) || (v.isTextual && v.asText().isBlank())) null else v.toString()
            is String -> v.ifBlank { null }
            is Collection<*> -> if (v.isEmpty()) null else v.joinToString(",", "[", "]") { valueText(it) ?: "" }
            is Map<*, *> -> if (v.isEmpty()) null else v.entries.sortedBy { it.key.toString() }.joinToString(",", "{", "}") { "${it.key}:${valueText(it.value)}" }
            is Double -> if (v % 1.0 == 0.0 && !v.isInfinite()) v.toLong().toString() else v.toString()
            else -> v.toString()
        }

        private fun text(n: JsonNode?): String? = when {
            n == null || n.isNull || n.isMissingNode -> null
            n.isObject && n.has("value") -> n.get("value").asText()
            n.isValueNode -> n.asText()
            else -> null
        }

        /**
         * A row's id: its `id` field, else the value of the column that opens it (the link /
         * identifier column), else empty (a row the rule can then only find by its route).
         */
        fun rowIdOf(row: JsonNode, idColumn: String?): String =
            text(row.get("id"))?.takeIf { it.isNotBlank() }
                ?: idColumn?.let { text(row.get(it)) }?.takeIf { it.isNotBlank() }
                ?: ""

        /** A row's label: its identifier column's value, when the listing has one. */
        fun rowLabelOf(row: JsonNode, labelColumn: String?): String? =
            labelColumn?.let { text(row.get(it)) }?.takeIf { it.isNotBlank() }

        /** The rows of a page as the rule reads them: ids, routes (rowRoute listings) and labels. */
        fun fetchedOf(
            rows: List<JsonNode>,
            idColumn: String?,
            labelColumn: String?,
            routeOf: ((JsonNode) -> String?)?,
            total: Long?,
        ): Sideways.FetchedPage = Sideways.FetchedPage(
            ids = rows.map { rowIdOf(it, idColumn) },
            routes = routeOf?.let { f -> rows.map { f(it) } },
            labels = labelColumn?.let { rows.map { r -> rowLabelOf(r, it) } },
            total = total,
        )

        /**
         * The rows of the listing [listingId] in the answer to its `search` action: the data of the
         * fragment carrying its page (`data[<listing id>].page` or `data.page`), with the total.
         */
        fun searchAnswerOf(increment: JsonNode, listingId: String): Pair<List<JsonNode>, Long?>? {
            for (fragment in increment.path("fragments")) {
                val data = fragment.path("data")
                if (!data.isObject) continue
                val listing = DatasetTree.ownListing(data, listingId)
                val page = listing.path("page")
                if (!page.isObject) continue
                val total = page.path("totalElements").takeIf { it.isNumber || it.isTextual }?.asText()?.toLongOrNull()
                return DatasetTree.rowsOf(listing) to total
            }
            return null
        }
    }
}
