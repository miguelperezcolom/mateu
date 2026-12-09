package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode

/**
 * Whole-row open on a listing (decision U1 — the same rule as the web's libs/mateu `rowOpen.ts`,
 * Redwood's `isDisplayColumn` and React Native's `core/rowOpen.ts`).
 *
 * A NAVIGABLE listing (it declares a `rowRoute`, or a column carries `actionId: "view"`) opens a
 * row's record from ANY cell, not only from the link column — except the cells with a click of
 * their own: inline editors, buttons, links, menus, action groups, components, any column with its
 * own actionId. In the JTable: a single click on such a row opens it (a double click when the
 * listing has multi-selection, where the single click is the platform's "select"), Enter opens the
 * selected row, and modified clicks (Ctrl/Shift/Meta) only ever select.
 *
 * Side-effect-free, unit-tested by RowOpenTest.
 */
object RowOpen {

    const val ROW_OPEN_ACTION_ID = "view"

    private val DISPLAY_DATA_TYPES = setOf("action", "actionGroup", "menu", "component", "link", "button")
    private val DISPLAY_STEREOTYPES = setOf("button", "link", "html")

    /** How a row opens: by route (rowRoute wins), or by running the `view` action with the row. */
    sealed interface Open {
        data class Route(val template: String) : Open
        data class Action(val actionId: String) : Open
    }

    /** What opening one row does. */
    sealed interface Target {
        data class Route(val route: String) : Target
        /** A route that is a whole URL (`${'$'}{row.imageLarge}`): the browser opens it, not the UI. */
        data class Url(val url: String) : Target
        data class Action(val actionId: String) : Target
    }

    /** The part of a column the rule reads. */
    data class Column(
        val dataType: String = "",
        val stereotype: String = "",
        val actionId: String = "",
        val editable: Boolean = false,
    )

    fun openOf(rowRoute: String?, columns: List<Column>): Open? = when {
        !rowRoute.isNullOrBlank() -> Open.Route(rowRoute)
        columns.any { it.actionId == ROW_OPEN_ACTION_ID } -> Open.Action(ROW_OPEN_ACTION_ID)
        else -> null
    }

    /** A column whose cells keep their own click; an unknown column (null) counts as one too. */
    fun isDisplayColumn(c: Column?): Boolean {
        if (c == null) return true
        if (c.editable) return true
        if (c.dataType in DISPLAY_DATA_TYPES) return true
        if (c.stereotype in DISPLAY_STEREOTYPES) return true
        return c.actionId.isNotBlank() && c.actionId != ROW_OPEN_ACTION_ID
    }

    /** The row fields a rowRoute names (`people/${'$'}{row.id}` → `id`): a row fetched from a source
     *  carries only what the listing keeps, so these are kept too (RN's / the web's rowRouteFields). */
    fun rowRouteFields(template: String?): List<String> =
        if (template.isNullOrBlank()) emptyList()
        else Regex("""\$\{\s*row\.([A-Za-z0-9_]+)""").findAll(template).map { it.groupValues[1] }.distinct().toList()

    /**
     * The scopes a row route reads besides the row: the listing's `state` and `data`, and `route`
     * (the path parameters of every level of the route on screen). Each a Map or a JsonNode.
     */
    data class Scope(val state: Any? = null, val data: Any? = null, val route: Any? = null)

    private val PLACEHOLDER = Regex("""\$\{([^}]*)}""")
    private val SCOPED_PATH = Regex("""^\s*(row|state|data|route)((?:\.[A-Za-z0-9_$]+)+)\s*$""")
    private val RELATIVE_PREFIX = Regex("""^(?:\.\.?(?:/|$))+""")

    private fun at(root: Any?, path: List<String>): Any? {
        var v: Any? = root
        for (k in path) v = when (v) {
            is JsonNode -> v.get(k)
            is Map<*, *> -> v[k]
            else -> null
        }
        return v
    }

    private fun textOf(v: Any?): String? = when (v) {
        null -> null
        is JsonNode -> when {
            v.isNull || v.isMissingNode -> null
            v.isObject && v.has("value") -> v.get("value").asText()
            v.isValueNode -> v.asText()
            else -> v.toString()
        }
        is Map<*, *> -> if (v.containsKey("value")) v["value"]?.toString() else v.toString()
        is Double -> if (v % 1.0 == 0.0 && !v.isInfinite()) v.toLong().toString() else v.toString()
        else -> v.toString()
    }

    /** encodeURIComponent: everything but `A-Za-z0-9 - _ . ! ~ * ' ( )` percent-encoded (UTF-8). */
    private fun encodeComponent(value: String): String = buildString {
        for (b in value.toByteArray(Charsets.UTF_8)) {
            val c = (b.toInt() and 0xff).toChar()
            if (c.isLetterOrDigit() && c.code < 128 || c in "-_.!~*'()") append(c)
            else append('%').append("%02X".format(b.toInt() and 0xff))
        }
    }

    /**
     * Where a click on a row goes (conformance/client/row-routes.json — the same rule as the web's
     * rowRoute.ts, Redwood's content.mjs and React Native's core/rowOpen.ts): the template
     * interpolated against the row and the listing's scopes, then resolved against the route on
     * screen ([current], mount-relative). `./x` / `../x` go UNDER it (a directory, its query
     * dropped, never above the mount root); `/x` and a bare `x` are mount-relative; a whole URL is
     * left as it is. Values are path segments (percent-encoded) unless the template is ONE
     * placeholder. A missing/empty value, or a dot segment from a value, gives null. The result is
     * the route WITHOUT a leading `/`, or the URL.
     */
    fun routeOf(template: String, row: JsonNode?, scope: Scope = Scope(), current: String = ""): String? {
        if (row == null || template.isEmpty()) return null
        val whole = Regex("""^\s*\$\{[^}]*}\s*$""").matches(template)
        val routeScope = scope.route ?: when (val d = scope.data) {
            is JsonNode -> d.get("_routeParams")
            is Map<*, *> -> d["_routeParams"]
            else -> null
        }
        var unresolved = false
        val resolved = PLACEHOLDER.replace(template) { m ->
            val p = SCOPED_PATH.matchEntire(m.groupValues[1])
            val value = p?.let {
                val root: Any? = when (it.groupValues[1]) {
                    "row" -> row
                    "state" -> scope.state
                    "data" -> scope.data
                    else -> routeScope
                }
                textOf(at(root, it.groupValues[2].substring(1).split('.')))
            }
            if (value.isNullOrEmpty()) { unresolved = true; "" }
            else if (whole) value.trim() else encodeComponent(value)
        }
        if (unresolved || resolved.contains("\${")) return null
        if (isExternal(resolved)) return resolved.trim()
        // the relative prefix is the TEMPLATE's own: a value never moves the route up
        val prefix = RELATIVE_PREFIX.find(template.trim())?.value.orEmpty()
        var rest = resolved.trim().substring(prefix.length)
        val q = rest.indexOfFirst { it == '?' || it == '#' }
        val query = if (q >= 0) rest.substring(q) else ""
        if (q >= 0) rest = rest.substring(0, q)
        val restSegments = rest.split('/').filter { it.isNotEmpty() }
        if (restSegments.any { it == "." || it == ".." }) return null
        val base = ArrayList<String>()
        if (prefix.isNotEmpty()) {
            base += current.split('?', '#')[0].split('/').filter { it.isNotEmpty() }
            for (step in prefix.split('/')) if (step == ".." && base.isNotEmpty()) base.removeAt(base.size - 1)
        }
        return (base + restSegments).joinToString("/") + query
    }

    /**
     * Whether a route leaves the app: it carries a scheme (`https://…`, `mailto:`, a refused
     * `javascript:`) or is protocol-relative (`//host`). Same rule as the web's isExternalRoute.
     */
    fun isExternal(route: String): Boolean {
        val r = route.trim()
        return Regex("^[a-zA-Z][a-zA-Z0-9+.-]*:").containsMatchIn(r) || r.startsWith("//")
    }

    /** Rows that never open: group/totals markers and rows flagged `viewable: false`. */
    fun rowOpens(row: JsonNode?): Boolean =
        row != null && row.isObject && !row.has("__mateuGroup") && !(row.path("viewable").isBoolean && !row.path("viewable").asBoolean())

    fun targetOf(open: Open?, row: JsonNode?, scope: Scope = Scope(), current: String = ""): Target? {
        if (open == null || !rowOpens(row)) return null
        return when (open) {
            is Open.Route -> routeOf(open.template, row, scope, current)?.let {
                if (!isExternal(it)) Target.Route(it) else Target.Url(if (it.startsWith("//")) "https:$it" else it)
            }
            is Open.Action -> Target.Action(open.actionId)
        }
    }

    /**
     * Whether this mouse click on a cell of this column opens the row: a navigable listing, a
     * non-display cell, an unmodified primary click — single, or double when single clicks mean
     * "select" (multi-selection listings).
     */
    fun clickOpens(
        open: Open?, column: Column?, clickCount: Int, modified: Boolean, multiSelection: Boolean,
    ): Boolean {
        if (open == null || modified) return false
        if (isDisplayColumn(column)) return false
        return clickCount == (if (multiSelection) 2 else 1)
    }
}
