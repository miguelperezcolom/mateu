package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import com.intellij.ui.JBColor
import com.intellij.ui.components.JBLabel
import com.intellij.util.ui.JBUI
import io.mateu.ijp.state.AppContext
import java.awt.BorderLayout
import java.awt.FlowLayout
import java.awt.Font
import javax.accessibility.AccessibleContext
import javax.accessibility.AccessibleRole
import javax.swing.JButton
import javax.swing.JPanel

/**
 * The bulk bar (design/backoffice-components.md §4): the actions on a grid's / listing's SELECTED
 * rows, drawn just above the rows and only while some are selected — "{n} selected", the actions
 * (§B's tree: groups as menus, `enabledWhen`/`disabledReason` against THIS grid's selection, the
 * `confirm` question, "More ▾" overflow through [ActionBar]) and "Clear selection".
 *
 * Wire: `FormFieldDto.bulkActions` on a grid field (its selection is `<fieldId>_selected_items`) and
 * `CrudlDto.bulkBar` on a listing (the toolbar actions that need a selection move into the bar).
 * The pure rules live in [BulkBars]; no Swing there.
 */
object BulkBars {

    /** A grid field's bulk actions (`FormFieldDto.bulkActions`), empty when it declares none. */
    fun actionsOf(field: JsonNode): List<JsonNode> =
        field.path("bulkActions").takeIf { it.isArray }?.filter { it.isObject }.orEmpty()

    /**
     * Whether a listing toolbar action belongs in the bulk bar: it needs a selection
     * (`rowsSelectedRequired`, or an `enabledWhen` reading `selectionCount`) — a group when one of
     * its children does.
     */
    fun needsSelection(node: JsonNode): Boolean =
        node.path("rowsSelectedRequired").asBoolean(false) ||
            node.path("enabledWhen").asText("").contains("selectionCount") ||
            node.path("children").let { kids -> kids.isArray && kids.any { it.isObject && needsSelection(it) } }

    /** A listing's toolbar split into (the bulk bar's actions, the ones that stay in the toolbar). */
    fun splitToolbar(toolbar: List<JsonNode>, bulkBar: Boolean): Pair<List<JsonNode>, List<JsonNode>> =
        if (!bulkBar) emptyList<JsonNode>() to toolbar else toolbar.partition { needsSelection(it) }

    private fun actionIdOf(node: JsonNode): String =
        node.path("actionId").asText("").ifBlank { node.path("id").asText("") }

    /**
     * The action ids a page's bulk bars draw: every listing below [components] asking for a bulk bar
     * (`bulkBar`), the actions of its toolbar that need a selection. The page's own toolbar repeats a
     * listing page's actions; these are drawn in the bar INSTEAD, so the page leaves them out.
     */
    fun bulkActionIdsBelow(components: Iterable<JsonNode>): Set<String> {
        val out = LinkedHashSet<String>()
        fun walk(n: JsonNode) {
            if (n.isArray) { n.forEach(::walk); return }
            if (!n.isObject) return
            val meta = n.path("metadata")
            if (meta.path("type").asText("") == "Crud" && meta.path("bulkBar").asBoolean(false)) {
                meta.path("toolbar").filter { it.isObject && needsSelection(it) }
                    .map(::actionIdOf).filter { it.isNotBlank() }.forEach { out += it }
            }
            n.path("children").let { if (it.isArray) walk(it) }
        }
        components.forEach(::walk)
        return out
    }

    /** [metadata] without the toolbar actions whose id is in [ids] (the same node when none goes). */
    fun withoutToolbarActions(metadata: JsonNode, ids: Set<String>): JsonNode {
        val toolbar = metadata.path("toolbar")
        if (ids.isEmpty() || !toolbar.isArray || toolbar.none { actionIdOf(it) in ids } || metadata !is ObjectNode) return metadata
        val copy = metadata.deepCopy()
        val kept = copy.putArray("toolbar")
        toolbar.filter { actionIdOf(it) !in ids }.forEach { kept.add(it) }
        return copy
    }
}

/**
 * The bar itself: hidden while [count] is 0; otherwise the count, the [actions] (an [ActionBar]
 * evaluated against [listingId]'s selection) and "Clear selection", which calls [clear]. It is a
 * TOOL_BAR for assistive technology, named "Actions on the selected rows". It follows the selection
 * through the context's live actions: whoever changes the selection calls
 * [AppContext.refreshLiveActions].
 */
class BulkBar(
    ctx: AppContext,
    actions: List<JsonNode>,
    listingId: String?,
    private val count: () -> Int,
    clear: () -> Unit,
) : JPanel(BorderLayout(JBUI.scale(12), 0)) {

    private val texts = ChromeLanguage.bulkBarTexts(MoneyValues.uiLocale())

    /** "{n} selected". */
    val countLabel = JBLabel().apply { font = font.deriveFont(Font.BOLD) }

    /** The actions on the selection (overflowing into "More ▾"). */
    val actionBar: ActionBar = ActionBar.of(ctx, actions, listingId)

    /** "Clear selection". */
    val clearButton = JButton(plain(texts.clearSelection)).apply {
        accessibleName(texts.clearSelection)
        addActionListener { clear() }
    }

    init {
        isOpaque = true
        background = JBColor.namedColor("Table.selectionInactiveBackground", JBColor(0xEDF3FE, 0x2E436E))
        border = JBUI.Borders.compound(
            JBUI.Borders.customLine(JBColor.border(), 1),
            JBUI.Borders.empty(4, 8),
        )
        add(countLabel, BorderLayout.WEST)
        add(actionBar, BorderLayout.CENTER)
        add(JPanel(FlowLayout(FlowLayout.RIGHT, 0, 0)).apply { isOpaque = false; add(clearButton) }, BorderLayout.EAST)
        accessibleName(texts.barName)
        ctx.registerLiveAction(this) { refresh() }
    }

    /** Shows / hides the bar and updates the count for the selection as it is now. */
    fun refresh() {
        val n = count()
        countLabel.text = texts.selected(n)
        val show = n > 0
        if (isVisible != show) {
            isVisible = show
            parent?.revalidate()
            parent?.repaint()
        }
    }

    override fun getAccessibleContext(): AccessibleContext {
        if (accessibleContext == null) {
            accessibleContext = object : AccessibleJPanel() {
                override fun getAccessibleRole(): AccessibleRole = AccessibleRole.TOOL_BAR
            }
        }
        return accessibleContext
    }
}
