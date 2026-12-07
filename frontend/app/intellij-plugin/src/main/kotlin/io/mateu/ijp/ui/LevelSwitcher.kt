package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode

/**
 * The switcher on a record level of the trail (navigation in depth §7) — GitHub's `owner / repo ▾`:
 * a record crumb opens a list of the other records of that level, and picking one replaces that
 * level's segment, keeping the deeper path when it still exists
 * (`/customers/acme/orders` → `/customers/globex/orders`).
 *
 * A 1:1 port of libs/mateu `levelSwitcher.ts` (the reference), pinned by
 * conformance/client/level-switcher.json (LevelSwitcherConformanceTest). Side-effect-free (no Swing).
 *
 * - **Which levels switch** ([switchableLevels]): a `record` level right below a `collection` level,
 *   or any level the server gave `siblings` of its own.
 * - **Where a pick goes** ([switchTarget]): the picked route, plus every deeper `collection` level's
 *   own segments, up to the first deeper `record` level (dropped); the picked route's query is kept.
 * - **The siblings** ([siblingsOf]): the rows of the page remembered for the collection the record was
 *   reached from, each at its own route, else at the level's route with its last segment swapped.
 * - **What the list shows** ([switcherEntries]): declared, then remembered, then recent — each route
 *   once, filtered by the text typed, the one on screen marked current.
 * - **Recent records** ([withRecent]): per level ([levelKeyOf]), newest first, at most [MAX_RECENTS];
 *   kept in memory per app session ([Recents]).
 */
object LevelSwitcher {

    const val MAX_RECENTS = 8

    /** A record of a level, as the server or the recents name it. */
    data class Named(val route: String, val label: String? = null)

    /** One level of the server's trail, as far as the switcher reads it. */
    data class Level(
        val route: String,
        val label: String? = null,
        val kind: String? = null,
        /** Records of this level the server named itself (a GeneralOverview's switcher). */
        val siblings: List<Named>? = null,
    )

    /** A record the switcher can go to. */
    data class Option(val route: String, val label: String?, val id: String)

    /** One line of the switcher's list: [text] = the label, else the id; [recent] = there only as a recent visit. */
    data class Entry(val route: String, val text: String, val current: Boolean, val recent: Boolean)

    /** The trail levels of the wire's `_trail` (siblings kept). */
    fun levelsOf(trail: JsonNode?): List<Level> {
        if (trail == null || !trail.isArray) return emptyList()
        return trail.map { n ->
            Level(
                route = n.path("route").asText(""),
                label = n.get("label")?.takeUnless { it.isNull }?.asText(),
                kind = n.get("kind")?.takeUnless { it.isNull }?.asText(),
                siblings = n.get("siblings")?.takeIf { it.isArray }?.map { s ->
                    Named(s.path("route").asText(""), s.get("label")?.takeUnless { it.isNull }?.asText())
                },
            )
        }
    }

    private fun segmentsOf(route: String?): List<String> =
        (route ?: "").split('?', '#')[0].split('/').filter { it.isNotEmpty() }

    private fun queryOf(route: String?): String {
        val r = route ?: ""
        val at = r.indexOf('?')
        if (at < 0) return ""
        return r.substring(at + 1).split('#')[0]
    }

    /** A route spelled one way, keeping its query: `/a/b?x=1`. */
    private fun withQuery(route: String?): String {
        val query = queryOf(route)
        return Sideways.normalizeRoute(route) + if (query.isNotEmpty()) "?$query" else ""
    }

    private fun blankAsNull(s: String?): String? = if (s.isNullOrEmpty()) null else s

    /** The trail levels that offer a switcher (indexes into the trail). */
    fun switchableLevels(trail: List<Level>): List<Int> = trail.indices.filter { i ->
        val level = trail[i]
        !level.siblings.isNullOrEmpty() || (level.kind == "record" && i > 0 && trail[i - 1].kind == "collection")
    }

    /** Where picking [chosen] at level [index] goes (see the class comment). */
    fun switchTarget(trail: List<Level>, index: Int, chosen: String): String {
        val base = segmentsOf(chosen)
        val kept = ArrayList<String>()
        for (j in index + 1 until trail.size) {
            if (trail[j].kind != "collection") break
            val parent = segmentsOf(trail[j - 1].route)
            val own = segmentsOf(trail[j].route)
            val extends = own.size > parent.size && parent.indices.all { own[it] == parent[it] }
            if (!extends) break
            kept += own.drop(parent.size)
        }
        val query = queryOf(chosen)
        return "/" + (base + kept).joinToString("/") + if (query.isNotEmpty()) "?$query" else ""
    }

    /** The rows of a remembered page as records of the level whose record is at [levelRoute]. */
    fun siblingsOf(ids: List<String>?, routes: List<String?>?, labels: List<String?>?, levelRoute: String): List<Option> {
        if (ids == null) return emptyList()
        val segments = segmentsOf(levelRoute)
        return ids.mapIndexed { i, id ->
            val own = routes?.getOrNull(i)
            val route = if (!own.isNullOrEmpty()) {
                withQuery(own)
            } else {
                val swapped = segments.toMutableList()
                if (swapped.isEmpty()) swapped += ""
                swapped[swapped.size - 1] = Sideways.encodeComponent(id)
                "/" + swapped.joinToString("/")
            }
            Option(route, blankAsNull(labels?.getOrNull(i)), id)
        }
    }

    fun siblingsOf(page: Sideways.RememberedPage?, levelRoute: String): List<Option> =
        page?.let { siblingsOf(it.ids, it.routes, it.labels, levelRoute) } ?: emptyList()

    fun siblingsOf(page: Sideways.FetchedPage?, levelRoute: String): List<Option> =
        page?.let { siblingsOf(it.ids, it.routes, it.labels, levelRoute) } ?: emptyList()

    private fun idOfRoute(route: String): String = Sideways.decoded(segmentsOf(route).lastOrNull() ?: "")

    /** The switcher's list: server siblings, remembered siblings, recents — once each, filtered. */
    fun switcherEntries(
        current: String,
        declared: List<Named>? = null,
        siblings: List<Option>? = null,
        recents: List<Named>? = null,
        query: String? = null,
    ): List<Entry> {
        val here = withQuery(current)
        val seen = HashSet<String>()
        val out = ArrayList<Entry>()
        val q = (query ?: "").trim().lowercase()
        fun add(route: String, label: String?, id: String, recent: Boolean) {
            val key = withQuery(route)
            if (!seen.add(key)) return
            val text = if (label.isNullOrEmpty()) id else label
            if (q.isNotEmpty() && !text.lowercase().contains(q) && !id.lowercase().contains(q)) return
            out += Entry(key, text, key == here, recent)
        }
        declared?.forEach { add(it.route, it.label, idOfRoute(it.route), false) }
        siblings?.forEach { add(it.route, it.label, it.id, false) }
        recents?.forEach { add(it.route, it.label, idOfRoute(it.route), true) }
        return out
    }

    /** The recent records of a level with [visited] first (each route once, at most [max]). */
    fun withRecent(recents: List<Named>?, visited: Named, max: Int = MAX_RECENTS): List<Named> {
        val key = withQuery(visited.route)
        val rest = (recents ?: emptyList()).filter { withQuery(it.route) != key }
            .map { Named(withQuery(it.route), blankAsNull(it.label)) }
        return (listOf(Named(key, blankAsNull(visited.label))) + rest).take(maxOf(0, max))
    }

    /** The key a level's recents are kept under: the route of the level above it (its collection). */
    fun levelKeyOf(trail: List<Level>, index: Int): String {
        if (index <= 0) return Sideways.normalizeRoute(trail.getOrNull(index)?.route ?: "") + "#"
        return Sideways.normalizeRoute(trail[index - 1].route)
    }

    /** Whether the switcher has anything to offer besides the record on screen. */
    fun switcherHasChoices(entries: List<Entry>, searchable: Boolean): Boolean = searchable || entries.any { !it.current }

    /**
     * The entries once the collection's own search answered [answered] for [query]: the answer IS the
     * siblings (the query is not applied to them again); the declared ones and the recents are still
     * filtered locally.
     */
    fun searchedEntries(current: String, declared: List<Named>?, answered: List<Option>, recents: List<Named>?, query: String?): List<Entry> {
        fun filtered(list: List<Named>?, recent: Boolean): List<Named> =
            switcherEntries(current, declared = if (recent) null else list, recents = if (recent) list else null, query = query)
                .map { Named(it.route, it.text) }
        return switcherEntries(current, filtered(declared, false), answered, filtered(recents, true), null)
    }

    /**
     * Whether the page with [trail] shows a record at its last level (a `record` level or one with
     * siblings), and so is a recent visit of that level.
     */
    fun lastIsRecord(trail: List<Level>): Boolean =
        trail.lastOrNull()?.let { it.kind == "record" || !it.siblings.isNullOrEmpty() } == true

    /**
     * The recent records of every level, in memory for as long as the app session lives (the
     * desktop's counterpart of the web's sessionStorage `mateu-level-recents`), at most [maxLevels]
     * level keys (the least recently noted dropped).
     */
    class Recents(private val maxLevels: Int = 30) {
        private val levels = LinkedHashMap<String, List<Named>>()

        @Synchronized
        fun of(key: String): List<Named> = levels[key] ?: emptyList()

        @Synchronized
        fun note(key: String, route: String, label: String?) {
            val next = withRecent(levels[key], Named(route, label))
            levels.remove(key)
            levels[key] = next
            while (levels.size > maxLevels) levels.remove(levels.keys.first())
        }

        /** The page with [trail] was shown (titled [pageTitle]): its last level is a recent visit. */
        fun noteShown(trail: List<Level>, pageTitle: String?) {
            if (!lastIsRecord(trail)) return
            val last = trail.last()
            val label = last.label?.trim()?.ifEmpty { null } ?: pageTitle?.trim()?.ifEmpty { null }
            note(levelKeyOf(trail, trail.size - 1), last.route, label)
        }
    }
}
