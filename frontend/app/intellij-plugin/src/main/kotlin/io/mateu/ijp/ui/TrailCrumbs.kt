package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.api.text
import java.net.URLDecoder
import java.nio.charset.StandardCharsets

/**
 * The breadcrumb drawn from the server's TRAIL (navigation in depth, phase 2): the `_trail` key of
 * a view fragment's data — one `{route, label?, kind}` per level of the path the user navigated,
 * outermost first. The rule is conformance/client/trail-crumbs.json (the same in libs/mateu,
 * Redwood and React Native):
 *
 * - a level's text is its `label`; for the CURRENT (last) level without one, the page's own title;
 *   else the title seen at that route earlier in the session ([seen]); else its id (the last segment
 *   of its route, percent-decoded). A blank label counts as none;
 * - every crumb but the last links to its level's route;
 * - fewer than two levels draw nothing (the page title says that already).
 *
 * When the app's menu holds the FIRST level's exact route, that crumb becomes the menu path to it
 * ([withMenuPrefix]). The page's declared breadcrumbs win over all of this (the caller's choice).
 */
object TrailCrumbs {

    /** The reserved data key the trail travels under (Java's RouteTrail.KEY). */
    const val KEY = "_trail"

    data class Crumb(val text: String, val route: String? = null)

    /** A route as the cache keys it: a leading slash, no trailing slash, no query. */
    fun norm(route: String?): String {
        val path = (route ?: "").substringBefore('?').substringBefore('#').trim('/')
        return "/$path"
    }

    /**
     * The titles of the pages the user saw, by route — what names an ancestor the server cannot name
     * cheaply on a deep link. One per app session (the plugin's AppSession holds one).
     */
    class Seen {
        private val titles = LinkedHashMap<String, String>()

        @Synchronized fun note(route: String?, title: String?) {
            val t = title?.trim().orEmpty()
            if (route == null || t.isEmpty()) return
            titles[norm(route)] = t
            if (titles.size > 500) titles.remove(titles.keys.first())
        }

        @Synchronized fun titleOf(route: String?): String? = route?.let { titles[norm(it)] }
    }

    private fun lastSegment(route: String): String {
        val segment = norm(route).substringAfterLast('/')
        return try {
            URLDecoder.decode(segment.replace("+", "%2B"), StandardCharsets.UTF_8)
        } catch (_: Exception) {
            segment
        }
    }

    /** The crumbs of [trail] (see the class comment); [seen] maps a route to the title seen there. */
    fun crumbsOf(trail: JsonNode?, pageTitle: String?, seen: (String) -> String?): List<Crumb> {
        if (trail == null || !trail.isArray || trail.size() < 2) return emptyList()
        val levels = trail.toList()
        return levels.mapIndexed { i, level ->
            val route = level.text("route")
            val last = i == levels.size - 1
            val label = level.text("label").trim()
            val text = label.ifEmpty { null }
                ?: (if (last) pageTitle?.trim()?.ifEmpty { null } else null)
                ?: seen(route)?.trim()?.ifEmpty { null }
                ?: lastSegment(route)
            Crumb(text, if (last) null else route)
        }
    }

    /**
     * [crumbs] with the first one replaced by the menu path to its route, when the [menu] (the app
     * shell's `menu` options, `submenus` nested) holds that exact route: the groups, then the entry,
     * which keeps the crumb's route.
     */
    fun withMenuPrefix(crumbs: List<Crumb>, menu: JsonNode?): List<Crumb> {
        val first = crumbs.firstOrNull() ?: return crumbs
        val route = first.route ?: return crumbs
        val path = menuPath(menu, norm(route)) ?: return crumbs
        val prefix = path.dropLast(1).map { Crumb(it) } + Crumb(path.last(), route)
        return prefix + crumbs.drop(1)
    }

    /** The labels from the top of [menu] down to the entry whose route is [route], or null. */
    fun menuPath(menu: JsonNode?, route: String): List<String>? {
        if (menu == null || !menu.isArray) return null
        for (option in menu) {
            val label = option.text("label")
            val optionRoute = option.text("route")
            if (optionRoute.isNotBlank() && norm(optionRoute) == route) return listOf(label)
            val below = menuPath(option.path("submenus"), route)
            if (below != null) return if (label.isBlank()) below else listOf(label) + below
        }
        return null
    }
}
