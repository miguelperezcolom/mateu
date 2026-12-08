package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.state.Expressions

/**
 * Hierarchical actions (design/backoffice-components.md §B, "implementation contract"): the PURE
 * rules the plugin applies to an action tree — whether an item is shown and enabled (and why not),
 * the question it asks before running, the entries of a menu (sections, separators, submenus capped
 * at three levels) and which buttons of a row overflow into "More ▾".
 *
 * A port of libs/mateu `infra/ui/actionTree.ts` (the reference) over the plugin's own evaluator
 * ([Expressions]); both are held to conformance/client/action-enablement.json
 * (ActionTreeConformanceTest). The nodes are wire JSON: a `Button`, an `AppHeaderActionDto` or a
 * row's `ColumnAction` — the rules read only the members they share. No Swing here.
 */
object ActionTree {

    /** Menus are drawn three levels deep at most: the trigger's menu, a submenu, a sub-submenu. */
    const val MAX_MENU_DEPTH = 3

    private const val SELECTED_SUFFIX = "_selected_items"

    /** What an action's expressions see. `selectionCount` is derived from [selection]. */
    data class Scope(
        val state: Map<String, Any?> = emptyMap(),
        val data: Any? = null,
        val appState: Map<String, Any?> = emptyMap(),
        val appData: Any? = null,
        val selection: List<Any?> = emptyList(),
    )

    data class ActionState(
        val visible: Boolean,
        val enabled: Boolean,
        /** Why it is disabled (null when enabled or when nothing says why). */
        val reason: String?,
        /** The question to ask before running it (null: run at once). */
        val confirm: String?,
    )

    sealed class MenuEntry {
        data class Heading(val label: String) : MenuEntry()
        object Separator : MenuEntry() {
            override fun toString() = "Separator"
        }
        data class Item(
            val label: String,
            val actionId: String,
            val route: String,
            val enabled: Boolean,
            val reason: String?,
            val confirm: String?,
            /** A submenu's entries; null for a leaf. */
            val children: List<MenuEntry>?,
            val node: JsonNode,
        ) : MenuEntry()
    }

    /**
     * The selected rows a button's expressions see: its own listing's (`<listingId>_selected_items`),
     * else the crud's (`crud_selected_items`), else the first `*_selected_items` list by sorted key,
     * else none. Values may be plain lists (the live state) or JSON arrays (the wire state).
     */
    fun selectionOf(state: Map<String, Any?>?, listingId: String? = null): List<Any?> {
        if (state == null) return emptyList()
        if (!listingId.isNullOrBlank()) asList(state[listingId + SELECTED_SUFFIX])?.let { return it }
        asList(state["crud$SELECTED_SUFFIX"])?.let { return it }
        val key = state.keys.filter { it.endsWith(SELECTED_SUFFIX) && asList(state[it]) != null }.sorted().firstOrNull()
        return key?.let { asList(state[it]) } ?: emptyList()
    }

    private fun asList(v: Any?): List<Any?>? = when {
        v is List<*> -> v
        v is Collection<*> -> v.toList()
        v is JsonNode && v.isArray -> v.toList()
        else -> null
    }

    /** The evaluator's context for [scope]. */
    fun contextOf(scope: Scope): Map<String, Any?> = mapOf(
        "state" to scope.state,
        "data" to (scope.data ?: emptyMap<String, Any?>()),
        "appState" to scope.appState,
        "appData" to (scope.appData ?: emptyMap<String, Any?>()),
        "selection" to scope.selection,
        "selectionCount" to scope.selection.size,
    )

    /** An expression's truth; a failing one counts as TRUE (fail open: the server re-check is the backstop). */
    private fun holds(expression: String?, ctx: Map<String, Any?>): Boolean {
        if (expression.isNullOrBlank()) return true
        return try {
            Expressions.truthy(normalize(Expressions.evaluate(expression.trim(), ctx)))
        } catch (e: Exception) {
            true
        }
    }

    private fun normalize(v: Any?): Any? = if (v is JsonNode) when {
        v.isMissingNode || v.isNull -> null
        v.isBoolean -> v.asBoolean()
        v.isNumber -> v.asDouble()
        v.isTextual -> v.asText()
        else -> v
    } else v

    private fun text(template: String?, ctx: Map<String, Any?>): String? {
        if (template.isNullOrBlank()) return null
        return Expressions.interpolate(template, ctx).takeIf { it.isNotBlank() }
    }

    private fun JsonNode.str(field: String): String? = path(field).takeIf { it.isTextual }?.asText()
    private fun JsonNode.flag(field: String): Boolean = path(field).asBoolean(false)
    private fun JsonNode.kids(): List<JsonNode> = path("children").takeIf { it.isArray }?.filter { it.isObject }.orEmpty()

    /** Whether [node] is shown and enabled in [scope], why not, and what it asks first. */
    fun actionState(node: JsonNode, scope: Scope = Scope()): ActionState {
        val ctx = contextOf(scope)
        val visible = holds(node.str("visibleWhen"), ctx)
        val enabled = !node.flag("disabled") &&
            (!node.flag("rowsSelectedRequired") || scope.selection.isNotEmpty()) &&
            holds(node.str("enabledWhen"), ctx)
        return ActionState(
            visible = visible,
            enabled = enabled,
            reason = if (enabled) null else text(node.str("disabledReason"), ctx),
            confirm = text(node.str("confirm"), ctx),
        )
    }

    /** Whether a node still has something to show: a leaf when visible, a group when a child is. */
    fun hasVisibleContent(node: JsonNode, scope: Scope): Boolean {
        if (!actionState(node, scope).visible) return false
        val kids = node.kids()
        if (kids.isEmpty()) return true
        return kids.any { hasVisibleContent(it, scope) }
    }

    private fun labelOf(node: JsonNode): String = node.str("label") ?: ""
    private fun actionIdOf(node: JsonNode): String =
        node.str("actionId")?.takeIf { it.isNotBlank() } ?: node.str("methodNameInCrud") ?: ""

    /**
     * The entries of a menu built from [items] (a group's `children`) at menu level [level] (1 = the
     * trigger's own menu): hidden items and emptied groups dropped, a separator before an item that
     * asks for one and wherever the section changes (a heading when the new section has a name),
     * never a leading, trailing or doubled separator; a group opens a submenu up to level
     * [MAX_MENU_DEPTH], where it becomes a heading followed by its items, inlined.
     */
    fun menuEntries(items: List<JsonNode>?, scope: Scope = Scope(), level: Int = 1): List<MenuEntry> {
        val raw = ArrayList<MenuEntry>()
        var currentSection = ""
        var first = true
        for (node in items.orEmpty()) {
            if (!hasVisibleContent(node, scope)) continue
            val section = node.str("section")?.trim() ?: ""
            val sectionChanged = !first && section != currentSection
            if (node.flag("separatorBefore") || sectionChanged || (first && section.isNotEmpty())) {
                raw += MenuEntry.Separator
                if (section.isNotEmpty() && (sectionChanged || first)) raw += MenuEntry.Heading(section)
            }
            currentSection = section
            first = false
            val state = actionState(node, scope)
            val kids = node.kids()
            if (kids.isNotEmpty()) {
                if (level >= MAX_MENU_DEPTH) {
                    raw += MenuEntry.Separator
                    raw += MenuEntry.Heading(labelOf(node))
                    raw += menuEntries(kids, scope, level)
                    raw += MenuEntry.Separator
                    continue
                }
                raw += MenuEntry.Item(
                    labelOf(node), actionIdOf(node), node.str("route") ?: "",
                    state.enabled, state.reason, state.confirm, menuEntries(kids, scope, level + 1), node,
                )
                continue
            }
            raw += MenuEntry.Item(
                labelOf(node), actionIdOf(node), node.str("route") ?: "",
                state.enabled, state.reason, state.confirm, null, node,
            )
        }
        return tidySeparators(raw)
    }

    /** No separator first, last or twice in a row. */
    private fun tidySeparators(entries: List<MenuEntry>): List<MenuEntry> {
        val out = ArrayList<MenuEntry>()
        for (entry in entries) {
            if (entry is MenuEntry.Separator && (out.isEmpty() || out.last() is MenuEntry.Separator)) continue
            out += entry
        }
        while (out.isNotEmpty() && out.last() is MenuEntry.Separator) out.removeAt(out.size - 1)
        return out
    }

    /**
     * Which buttons stay inline and which go into "More ▾" when only [capacity] fit: hidden ones
     * dropped; all inline when they fit; otherwise `capacity - 1` slots (one is the "More" trigger)
     * go first to the primary-styled buttons, then to the rest, both in declared order; the inline
     * ones keep their declared order and the remainder become the "More" menu, in declared order.
     */
    fun overflowSplit(buttons: List<JsonNode>, capacity: Int, scope: Scope = Scope()): Pair<List<JsonNode>, List<JsonNode>> {
        val shown = buttons.filter { hasVisibleContent(it, scope) }
        if (shown.size <= capacity) return shown to emptyList()
        val slots = maxOf(0, capacity - 1)
        val chosen = java.util.IdentityHashMap<JsonNode, Boolean>()
        for (b in shown) if (chosen.size < slots && b.str("buttonStyle").equals("primary", ignoreCase = true)) chosen[b] = true
        for (b in shown) if (chosen.size < slots) chosen[b] = true
        return shown.filter { chosen.containsKey(it) } to shown.filterNot { chosen.containsKey(it) }
    }
}
