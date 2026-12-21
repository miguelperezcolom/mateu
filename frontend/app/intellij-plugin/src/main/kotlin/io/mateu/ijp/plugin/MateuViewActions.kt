package io.mateu.ijp.plugin

import com.intellij.icons.AllIcons
import com.intellij.openapi.actionSystem.ActionGroup
import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.actionSystem.ex.ActionUtil
import com.intellij.openapi.project.DumbAware
import io.mateu.ijp.state.AppContext
import io.mateu.ijp.state.ToolbarSpec
import io.mateu.ijp.ui.ActionMenus
import io.mateu.ijp.ui.ActionTree
import com.intellij.openapi.actionSystem.DefaultActionGroup
import com.intellij.openapi.actionSystem.Separator
import javax.swing.Icon

/**
 * A live [ActionGroup] over [AppContext.viewActions]: the Mateu view's toolbar buttons surfaced as
 * native IDE actions — an ActionToolbar in the editor-tab header of every view. Children are re-read on every action-update cycle, so a
 * navigation inside the view (e.g. view → edit) swaps the buttons automatically; instances are
 * cached per spec so the toolbar doesn't rebuild when nothing changed.
 */
fun viewActionGroup(ctx: AppContext): ActionGroup = object : ActionGroup(), DumbAware {
    private val cache = HashMap<Pair<ToolbarSpec, com.fasterxml.jackson.databind.JsonNode?>, AnAction>()
    override fun getChildren(e: AnActionEvent?): Array<AnAction> =
        ctx.viewActions.map { spec ->
            cache.getOrPut(spec to spec.node) {
                if (spec.group && spec.node != null) MateuToolbarMenu(ctx, spec) else MateuToolbarAction(ctx, spec)
            }
        }.toTypedArray()
}

/**
 * A toolbar menu (§B: a ButtonGroup, or a split button's rest) as the host's popup group: its tree
 * re-read from the live state each time it opens — submenus up to three levels, section headings as
 * titled separators (the platform's idiom), plain separators, disabled items with their reason as
 * the description the IDE shows and reads.
 */
private class MateuToolbarMenu(
    private val ctx: AppContext,
    private val spec: ToolbarSpec,
) : ActionGroup(spec.label, true), DumbAware {
    init {
        templatePresentation.putClientProperty(ActionUtil.SHOW_TEXT_IN_TOOLBAR, true)
    }
    override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.EDT
    override fun update(e: AnActionEvent) {
        val node = spec.node ?: return
        val scope = ctx.actionScope(spec.listingId)
        val state = ActionTree.actionState(node, scope)
        e.presentation.isVisible = ActionTree.hasVisibleContent(node, scope)
        e.presentation.isEnabled = state.enabled
        e.presentation.description = state.reason
    }
    override fun getChildren(e: AnActionEvent?): Array<AnAction> {
        val node = spec.node ?: return EMPTY_ARRAY
        val children = node.path("children").filter { it.isObject }
        return actionsOf(ctx, ActionTree.menuEntries(children, ctx.actionScope(spec.listingId)))
    }
}

/** [entries] as IDE actions: an item → an action (a group → a popup group), a heading → a titled separator. */
private fun actionsOf(ctx: AppContext, entries: List<ActionTree.MenuEntry>): Array<AnAction> {
    val out = ArrayList<AnAction>()
    var pendingSeparator = false
    for (entry in entries) {
        when (entry) {
            is ActionTree.MenuEntry.Separator -> pendingSeparator = true
            is ActionTree.MenuEntry.Heading -> { out += Separator(entry.label); pendingSeparator = false }
            is ActionTree.MenuEntry.Item -> {
                if (pendingSeparator) { out += Separator.getInstance(); pendingSeparator = false }
                out += if (entry.children != null) {
                    val kids = actionsOf(ctx, entry.children)
                    object : DefaultActionGroup(entry.label, kids.toList()), DumbAware {
                        init { isPopup = true }
                        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.EDT
                        override fun update(e: AnActionEvent) {
                            e.presentation.isEnabled = entry.enabled
                            e.presentation.description = entry.reason
                        }
                    }
                } else {
                    object : AnAction(entry.label), DumbAware {
                        override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.EDT
                        override fun update(e: AnActionEvent) {
                            e.presentation.isEnabled = entry.enabled
                            e.presentation.description = entry.reason
                        }
                        override fun actionPerformed(e: AnActionEvent) =
                            ActionMenus.confirmThen(ctx.contentPane, entry.confirm, entry.node) { ActionMenus.pressing(ctx)(entry.node) }
                    }
                }
            }
        }
    }
    return out.toTypedArray()
}

private class MateuToolbarAction(
    private val ctx: AppContext,
    private val spec: ToolbarSpec,
) : AnAction(spec.label.ifBlank { spec.actionId }, null, iconFor(spec.actionId)), DumbAware {
    init {
        // Icon-only toolbar buttons would hide the (often dynamic) Mateu labels — always show text.
        // Replaces the deprecated (scheduled-for-removal) `displayTextInToolbar()` override.
        templatePresentation.putClientProperty(ActionUtil.SHOW_TEXT_IN_TOOLBAR, true)
    }
    override fun getActionUpdateThread(): ActionUpdateThread = ActionUpdateThread.EDT
    override fun update(e: AnActionEvent) {
        val node = spec.node
        if (node == null) { e.presentation.isEnabled = !spec.disabled; return }
        // §B: visibleWhen / enabledWhen / rowsSelectedRequired over the live state and selection,
        // the reason as the description the IDE shows (status bar / tooltip) and reads
        val scope = ctx.actionScope(spec.listingId)
        val state = ActionTree.actionState(node, scope)
        e.presentation.isVisible = state.visible
        e.presentation.isEnabled = state.enabled
        e.presentation.description = state.reason
    }
    override fun actionPerformed(e: AnActionEvent) {
        val question = spec.node?.let { ActionTree.actionState(it, ctx.actionScope(spec.listingId)).confirm }
        ActionMenus.confirmThen(ctx.contentPane, question, spec.node) { ctx.pressButton(spec.actionId, spec.route, spec.parameters) }
    }
}

/** Platform icons for the well-known CRUD action ids; unknown actions render as text-only buttons. */
private fun iconFor(actionId: String): Icon? = when (actionId.lowercase()) {
    "edit" -> AllIcons.Actions.Edit
    "new" -> AllIcons.General.Add
    "save" -> AllIcons.Actions.MenuSaveall
    "cancel", "cancel-edit" -> AllIcons.Actions.Cancel
    "cancel-view" -> AllIcons.Actions.Back // the CRUD detail's "Back to list"
    "delete" -> AllIcons.Actions.GC
    "import" -> AllIcons.ToolbarDecorator.Import
    "export", "excel", "exporttoexcel" -> AllIcons.ToolbarDecorator.Export
    "history" -> AllIcons.Vcs.History
    "search", "refresh" -> AllIcons.Actions.Refresh
    else -> null
}
