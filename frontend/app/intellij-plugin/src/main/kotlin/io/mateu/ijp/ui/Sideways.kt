package io.mateu.ijp.ui

import java.net.URLDecoder

/**
 * Sideways navigation from a remembered collection: the automatic previous / next record — a 1:1
 * port of libs/mateu `sideways.ts` (the reference), pinned by conformance/client/sideways.json
 * (SidewaysConformanceTest).
 *
 * When a row is opened from a collection, the plugin remembers that collection's page as it was on
 * screen ([RememberedPage]). A record page that declares no peer navigation of its own then gets
 * previous / next from it: the rows on either side of the one on screen, or — at the edge of the
 * page — a step to the adjacent page ([Step.Page]), which the renderer asks the collection's own
 * search for and then lands on its first (next) or last (previous) row ([landingOf]).
 *
 * The record on screen is found by its route when the rows carry routes (query and trailing `/`
 * ignored, a leading `/` implied), else by the LAST path segment of the route on screen equal to one
 * of the ids; a peer's route is then the route on screen with that segment replaced (percent-encoded).
 * Not found → no sideways navigation at all.
 */
object Sideways {

    /** A collection's page as it was on screen when a row was opened. */
    data class RememberedPage(
        val ids: List<String>,
        val routes: List<String?>? = null,
        val labels: List<String?>? = null,
        val page: Int,
        val size: Int,
        val total: Long? = null,
    )

    /** One way to move sideways: a record's route, or the adjacent page (then [landingOf]). */
    sealed interface Step {
        data class Route(val route: String, val label: String?) : Step
        data class Page(val page: Int, val pick: Pick) : Step
    }

    enum class Pick { FIRST, LAST }

    data class Result(val prev: Step?, val next: Step?) {
        val isEmpty: Boolean get() = prev == null && next == null
    }

    /** The rows of the adjacent page, as the collection's search answered them. */
    data class FetchedPage(
        val ids: List<String>,
        val routes: List<String?>? = null,
        val labels: List<String?>? = null,
        val total: Long? = null,
    )

    data class Landing(val route: String, val page: RememberedPage)

    private data class Match(val index: Int, val segment: Int)

    private fun segmentsOf(route: String): MutableList<String> =
        route.split('?', '#')[0].split('/').filter { it.isNotEmpty() }.toMutableList()

    /** A route spelled one way: `/a/b`, no query, no trailing `/`. */
    fun normalizeRoute(route: String?): String = "/" + segmentsOf(route ?: "").joinToString("/")

    internal fun decoded(segment: String): String = try {
        // decodeURIComponent: `+` stays a plus
        URLDecoder.decode(segment.replace("+", "%2B"), Charsets.UTF_8)
    } catch (_: Exception) {
        segment
    }

    /** encodeURIComponent: everything but `A-Za-z0-9 - _ . ! ~ * ' ( )` percent-encoded (UTF-8). */
    internal fun encodeComponent(value: String): String = buildString {
        for (b in value.toByteArray(Charsets.UTF_8)) {
            val c = (b.toInt() and 0xff).toChar()
            if (c.isLetterOrDigit() && c.code < 128 || c in "-_.!~*'()") append(c)
            else append('%').append("%02X".format(b.toInt() and 0xff))
        }
    }

    private fun matchOf(page: RememberedPage, current: String): Match? {
        val here = normalizeRoute(current)
        val routes = page.routes ?: emptyList()
        for (i in page.ids.indices) {
            val route = routes.getOrNull(i)
            if (!route.isNullOrEmpty() && normalizeRoute(route) == here) return Match(i, -1)
        }
        val segments = segmentsOf(current)
        for (s in segments.indices.reversed()) {
            val index = page.ids.indexOf(decoded(segments[s]))
            if (index >= 0) return Match(index, s)
        }
        return null
    }

    /** Where the record on screen sits among the remembered rows; null when it is not one of them. */
    fun indexOf(page: RememberedPage?, current: String): Int? =
        page?.takeIf { it.ids.isNotEmpty() }?.let { matchOf(it, current)?.index }

    private fun routeAt(page: RememberedPage, index: Int, current: String, segment: Int): String? {
        val own = page.routes?.getOrNull(index)
        if (!own.isNullOrEmpty()) return normalizeRoute(own)
        if (segment < 0) return null
        val segments = segmentsOf(current)
        segments[segment] = encodeComponent(page.ids[index])
        return "/" + segments.joinToString("/")
    }

    private fun labelAt(page: RememberedPage, index: Int): String? =
        page.labels?.getOrNull(index)?.takeIf { it.isNotEmpty() }

    /** Whether pages follow this one. */
    fun hasNextPage(page: RememberedPage): Boolean {
        if (page.size <= 0) return false
        page.total?.let { return (page.page + 1).toLong() * page.size < it }
        return page.ids.size >= page.size
    }

    /** Previous / next of the record on screen ([current], mount-relative), from the remembered page. */
    fun sidewaysOf(page: RememberedPage?, current: String): Result {
        val none = Result(null, null)
        if (page == null || page.ids.isEmpty()) return none
        val match = matchOf(page, current) ?: return none
        fun step(index: Int): Step? =
            routeAt(page, index, current, match.segment)?.let { Step.Route(it, labelAt(page, index)) }
        val prev = if (match.index > 0) step(match.index - 1)
        else if (page.page > 0) Step.Page(page.page - 1, Pick.LAST) else null
        val next = if (match.index < page.ids.size - 1) step(match.index + 1)
        else if (hasNextPage(page)) Step.Page(page.page + 1, Pick.FIRST) else null
        return Result(prev, next)
    }

    /**
     * After a page step: the page now remembered and the route of the record to land on (its first
     * row going forward, its last going back) — or null when the page came back empty, or the
     * record on screen is no longer among the remembered rows.
     */
    fun landingOf(page: RememberedPage, current: String, step: Step.Page, fetched: FetchedPage?): Landing? {
        val match = matchOf(page, current) ?: return null
        if (fetched == null || fetched.ids.isEmpty()) return null
        val next = RememberedPage(
            ids = fetched.ids,
            routes = fetched.routes,
            labels = fetched.labels,
            page = step.page,
            size = page.size,
            total = fetched.total ?: page.total,
        )
        val index = if (step.pick == Pick.FIRST) 0 else next.ids.size - 1
        return routeAt(next, index, current, match.segment)?.let { Landing(it, next) }
    }
}
