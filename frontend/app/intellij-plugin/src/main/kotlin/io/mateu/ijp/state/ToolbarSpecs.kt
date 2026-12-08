package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.api.bool
import io.mateu.ijp.api.text

/** A toolbar button published to a native host toolbar (editor header / tool window title). */
data class ToolbarSpec(
    val actionId: String,
    val label: String,
    val disabled: Boolean,
    val primary: Boolean,
    val parameters: Map<String, Any?> = emptyMap(),
    /** A RouteLink button's route: pressing it NAVIGATES there (see [AppContext.pressButton]). */
    val route: String = "",
    /** A menu (a ButtonGroup, or a split button's rest): the host shows it as a popup of [node]'s children. */
    val group: Boolean = false,
) {
    /** The wire button (§B: `enabledWhen`/`visibleWhen`/`disabledReason`/`confirm`, a group's tree). */
    var node: JsonNode? = null

    /** The listing whose selection the button's expressions see (a listing's toolbar). */
    var listingId: String? = null
}

object ToolbarSpecs {
    /**
     * The wire buttons a native host toolbar shows; [params] turns a `parameters` node into a map.
     * A dropdown group (a Button with `children` and no action) is ONE menu entry (§B: its tree —
     * submenus, sections, separators — drawn as the host's popup); a SPLIT button is its primary
     * followed by a "More actions" menu of the rest.
     */
    fun of(buttons: List<JsonNode>, listingId: String? = null, params: (JsonNode) -> Map<String, Any?>): List<ToolbarSpec> =
        buttons.flatMap(::membersOf).mapNotNull { b ->
            val actionId = b.text("actionId", b.text("id"))
            val route = b.text("route")
            val group = isMenu(b)
            // "Back to list" (cancel-view) is pointless in the IDE: the listing stays visible in
            // its own tool window while the detail lives in an editor tab.
            if (!group && ((actionId.isBlank() && route.isBlank()) || actionId == "cancel-view")) null else ToolbarSpec(
                actionId = if (group) "" else actionId,
                label = b.text("label", actionId),
                disabled = b.bool("disabled"),
                primary = b.text("buttonStyle").equals("Primary", ignoreCase = true),
                parameters = if (group) emptyMap() else params(b.path("parameters")),
                route = if (group) "" else route,
                group = group,
            ).also { it.node = b; it.listingId = listingId }
        }

    private fun kidsOf(b: JsonNode) = b.path("children").takeIf { it.isArray }?.filter { it.isObject }.orEmpty()

    /** A dropdown: children and no action of its own (a split button is split first by [membersOf]). */
    private fun isMenu(b: JsonNode) = kidsOf(b).isNotEmpty() && b.text("actionId").isBlank() && !b.bool("split")

    /**
     * A toolbar entry as the native toolbar's entries: a SPLIT button (`split`) for its primary then
     * a "More actions" menu of the rest; any other button (a dropdown group included) for itself.
     */
    fun membersOf(b: JsonNode): List<JsonNode> {
        val kids = kidsOf(b)
        if (kids.isEmpty() || !b.bool("split")) return listOf(b)
        val primary = (b.deepCopy<JsonNode>() as com.fasterxml.jackson.databind.node.ObjectNode).apply { remove("children"); remove("split") }
        val rest = com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode().apply {
            put("label", "More actions")
            putArray("children").addAll(kids)
        }
        return listOf(primary, rest)
    }
}
