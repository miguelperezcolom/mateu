package io.mateu.ijp.ui

/**
 * Tabs that are URLs (`@Tab(key)` → `Tab.routeKey`), at any depth — the same rule as libs/mateu
 * `infra/ui/tabRoutes.ts` (`tabPathIndex`, `tabPathRoute`) and Java `TabPaths`.
 *
 * The keys are a SUFFIX of the record level, outermost first: `/hotels/42/conditions/prices` opens
 * `conditions` in the outer strip and `prices` in the strip that tab holds. A strip knows its own
 * keys and its `ancestors`: the keys of the tabs that hold it, outermost first (a holding tab
 * without a key is skipped). Pinned by conformance/client/tab-paths.json (TabPathsConformanceTest).
 *
 * Side-effect-free.
 */
object TabPaths {

    private fun segmentsOf(path: String?): List<String> =
        (path ?: "").substringBefore('?').substringBefore('#').split('/').filter { it.isNotEmpty() }

    /** `ancestors` sits in `segments` ending right before `at` (exclusive). */
    private fun precededBy(segments: List<String>, at: Int, ancestors: List<String>): Boolean {
        if (at - ancestors.size < 0) return false
        for (i in ancestors.indices) if (segments[at - ancestors.size + i] != ancestors[i]) return false
        return true
    }

    private fun keyed(keys: List<String?>): List<String> = keys.filterNotNull().filter { it.isNotEmpty() }

    /** Where the strip's tab suffix starts in `segments` (the whole length when the path has none). */
    private fun suffixStart(segments: List<String>, ancestors: List<String>, keys: List<String>): Int {
        for (i in segments.indices.reversed()) {
            if (segments[i] in keys && precededBy(segments, i, ancestors)) return i - ancestors.size
        }
        if (ancestors.isNotEmpty()) {
            for (end in segments.size downTo ancestors.size) {
                if (precededBy(segments, end, ancestors)) return end - ancestors.size
            }
        }
        return segments.size
    }

    /**
     * The index of the strip's tab the path names — the key ending the LAST occurrence of
     * `ancestors + key` — or -1.
     */
    fun tabPathIndex(path: String?, ancestors: List<String?>, keys: List<String?>): Int {
        val segments = segmentsOf(path)
        val outer = keyed(ancestors)
        for (i in segments.indices.reversed()) {
            val index = keys.indexOfFirst { !it.isNullOrEmpty() && it == segments[i] }
            if (index >= 0 && precededBy(segments, i, outer)) return index
        }
        return -1
    }

    /**
     * The path that opens `key` of a strip held by the tabs `ancestors`: what comes before the
     * strip's tab suffix, then the ancestors, then the key (a deeper key goes with the one it replaces).
     */
    fun tabPathRoute(path: String?, ancestors: List<String?>, keys: List<String?>, key: String): String {
        val segments = segmentsOf(path)
        val outer = keyed(ancestors)
        val start = suffixStart(segments, outer, keyed(keys))
        return "/" + (segments.subList(0, start) + outer + key).joinToString("/")
    }

    /**
     * Which tab a strip opens with: the one the route names (with the strip's ancestors), else the
     * one the wire marks `active`, else the first.
     */
    fun initialIndex(route: String?, ancestors: List<String?>, keys: List<String?>, active: List<Boolean>): Int {
        val count = maxOf(keys.size, active.size)
        if (count == 0) return -1
        val fromPath = if (route.isNullOrBlank()) -1 else tabPathIndex(route, ancestors, keys)
        if (fromPath in 0 until count) return fromPath
        val marked = active.indexOfFirst { it }
        return if (marked >= 0) marked else 0
    }
}
