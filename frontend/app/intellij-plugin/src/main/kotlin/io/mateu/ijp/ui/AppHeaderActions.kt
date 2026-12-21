package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.util.ui.JBUI
import io.mateu.ijp.api.text
import io.mateu.ijp.state.AppContext
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JPanel
import javax.swing.SwingUtilities

/**
 * The app's header actions (AppActionsSupplier → `AppDto.contextActions`): the web shells draw them
 * in the header; the plugin's shell has no top bar, so they sit at the top of the navigator. Each is
 * a button, or — with `children` — a "label ▾" menu button drawn with the §B menu model (submenus,
 * sections, separators, disabled items with their reason). Expressions see `appState` (and an empty
 * state and selection). A press runs the action APP-LEVEL (against the app's own class, like the
 * web's dispatchAppHeaderAction) or follows its `route`; its `confirm` is asked first.
 */
fun appHeaderActions(ctx: AppContext, appMetadata: JsonNode): JComponent? {
    val actions = appMetadata.path("contextActions").takeIf { it.isArray && !it.isEmpty }?.filter { it.isObject } ?: return null
    val session = ctx.session
    val rootRoute = appMetadata.text("rootRoute", appMetadata.text("route"))
    val serverSideType = appMetadata.text("serverSideType").ifBlank { null }
    val scope = { ActionTree.Scope(appState = session.appState) }
    val run: (JsonNode) -> Unit = { node ->
        val route = node.text("route")
        val actionId = node.text("actionId")
        if (route.isNotBlank()) ctx.openRoute(route)
        else if (actionId.isNotBlank()) session.executor.submit {
            val increment = runCatching {
                session.apiClient.runAction(
                    rootRoute, "", actionId, serverSideType, "app-header", emptyMap(), session.appState, emptyMap(),
                )
            }.getOrNull()
            if (increment != null) SwingUtilities.invokeLater { ctx.applyIncrement(increment) }
        }
    }
    val row = JPanel(FlushFlowLayout(JBUI.scale(6), JBUI.scale(4)))
    row.isOpaque = false
    row.border = JBUI.Borders.empty(4, 8)
    for (node in actions) {
        val label = node.text("label", node.text("actionId"))
        val hasChildren = node.path("children").let { it.isArray && it.size() > 0 }
        val button = JButton(plain(if (hasChildren) "$label ▾" else label))
        button.accessibleName(label)
        if (hasChildren) {
            val children = node.path("children").filter { it.isObject }
            button.addActionListener {
                ActionMenus.popup(label, children, scope(), run).also { button.putClientProperty(BUTTON_GROUP_MENU, it) }
                    .show(button, 0, button.height)
            }
        } else {
            button.addActionListener {
                ActionMenus.confirmThen(button, ActionTree.actionState(node, scope()).confirm, node) { run(node) }
            }
        }
        ActionMenus.applyState(button, node, scope())
        row.add(button)
    }
    return row
}
