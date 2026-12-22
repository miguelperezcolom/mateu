package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.state.ActionConfirmation
import io.mateu.ijp.state.ConfirmationAsked
import com.intellij.util.ui.JBUI
import io.mateu.ijp.state.AppContext
import java.awt.Component
import java.awt.Container
import java.awt.Dimension
import java.awt.Font
import java.awt.LayoutManager
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JMenu
import javax.swing.JMenuItem
import javax.swing.JOptionPane
import javax.swing.JPopupMenu

/**
 * Hierarchical actions on Swing (design/backoffice-components.md §B): the menu model of [ActionTree]
 * drawn the platform's way — a [JPopupMenu] whose groups are [JMenu] submenus (≤ 3 levels), section
 * headings as inert bold items, separators, disabled items carrying their REASON as tooltip and
 * accessible description; a `confirm` is asked before anything is sent; mnemonics give type-ahead.
 */
object ActionMenus {

    /** Client property of a heading item (not an action: never enabled). */
    const val HEADING = "mateu.menuHeading"

    /** Client property of a menu item holding the node it runs. */
    const val NODE = "mateu.actionNode"

    /** Client property of an [ActionBar]'s "More ▾" trigger holding its menu. */
    const val MORE_MENU = "mateu.moreMenu"

    /**
     * Asks [question] when there is one — titled and confirmed with the verb of [node], the action
     * that asks, and turned down with Cancel; runs [go] only when confirmed. With no display (a
     * headless render) a question is never answered yes.
     */
    fun confirmThen(parent: Component?, question: String?, node: JsonNode? = null, go: () -> Unit) {
        if (question.isNullOrBlank()) { go(); return }
        if (java.awt.GraphicsEnvironment.isHeadless()) return
        val texts = ActionConfirmation.textsOf(
            com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode()
                .apply { putObject("confirmationTexts").put("message", question) },
            ConfirmationAsked(label = node?.path("label")?.textValue()?.takeIf { "\${" !in it }, color = node?.path("color")?.textValue()),
            MoneyValues.uiLocale(),
        )
        val choice = JOptionPane.showOptionDialog(
            parent, plain(question), plain(texts.header), JOptionPane.OK_CANCEL_OPTION,
            if (texts.destructive) JOptionPane.WARNING_MESSAGE else JOptionPane.QUESTION_MESSAGE,
            null, arrayOf(texts.confirmationText, texts.denialText), texts.denialText,
        )
        if (choice == JOptionPane.OK_OPTION) go()
    }

    /** The default way a menu item runs: its route, else its action with its wire `parameters`. */
    fun pressing(ctx: AppContext): (JsonNode) -> Unit = { node ->
        val actionId = node.path("actionId").asText("").ifBlank { node.path("id").asText("") }
        ctx.pressButton(actionId, node.path("route").asText(""), ctx.jsonToParams(node.path("parameters")))
    }

    /**
     * Fills [menu] (a [JPopupMenu] or a [JMenu]) with [entries]; picking an enabled leaf asks its
     * confirmation and then calls [run] with its node.
     */
    fun fill(menu: JComponent, entries: List<ActionTree.MenuEntry>, run: (JsonNode) -> Unit) {
        val used = HashSet<Char>()
        for (e in entries) {
            when (e) {
                is ActionTree.MenuEntry.Separator -> when (menu) {
                    is JPopupMenu -> menu.addSeparator()
                    is JMenu -> menu.addSeparator()
                }
                is ActionTree.MenuEntry.Heading -> add(menu, heading(e.label))
                is ActionTree.MenuEntry.Item -> {
                    val item: JMenuItem = if (e.children != null) {
                        JMenu(plain(e.label)).also { sub -> fill(sub, e.children, run) }
                    } else {
                        JMenuItem(plain(e.label)).also { leaf ->
                            leaf.addActionListener { confirmThen(leaf.invokerRoot(), e.confirm, e.node) { run(e.node) } }
                        }
                    }
                    item.putClientProperty(NODE, e.node)
                    item.isEnabled = e.enabled
                    item.accessibleName(e.label)
                    if (!e.enabled && e.reason != null) {
                        item.toolTipText = plainTip(e.reason)
                        item.accessibleDescription(e.reason)
                    }
                    mnemonicFor(e.label, used)?.let { item.mnemonic = it.code }
                    add(menu, item)
                }
            }
        }
    }

    private fun add(menu: JComponent, item: JComponent) {
        when (menu) {
            is JPopupMenu -> menu.add(item)
            is JMenu -> menu.add(item)
            else -> menu.add(item)
        }
    }

    /** A section heading: a bold, inert item read as "<label>, heading". */
    fun heading(label: String): JMenuItem = JMenuItem(plain(label)).apply {
        isEnabled = false
        font = font.deriveFont(Font.BOLD)
        putClientProperty(HEADING, true)
        accessibleName(label)
        accessibleDescription("Section")
    }

    /** The first letter of [label] no other item of the menu took (type-ahead by first letter). */
    private fun mnemonicFor(label: String, used: MutableSet<Char>): Char? {
        val c = label.firstOrNull { it.isLetterOrDigit() }?.uppercaseChar() ?: return null
        return if (used.add(c)) c else null
    }

    private fun JComponent.invokerRoot(): Component? {
        var p: Component? = this
        while (p != null) {
            if (p is JPopupMenu) return p.invoker ?: p
            p = p.parent
        }
        return null
    }

    /**
     * A popup of a group's [children] evaluated against [scope] NOW (the menu is built each time it
     * opens, so it always reflects the current state and selection).
     */
    fun popup(title: String, children: List<JsonNode>, scope: ActionTree.Scope, run: (JsonNode) -> Unit): JPopupMenu =
        JPopupMenu(title).also { fill(it, ActionTree.menuEntries(children, scope), run) }

    /**
     * A control's look for its node in the current scope: shown / enabled, its reason as tooltip and
     * accessible description while disabled. Returns the state for callers that need more.
     */
    fun applyState(control: JComponent, node: JsonNode, scope: ActionTree.Scope, baseTooltip: String? = null): ActionTree.ActionState {
        val st = ActionTree.actionState(node, scope)
        control.isVisible = ActionTree.hasVisibleContent(node, scope)
        control.isEnabled = st.enabled
        if (!st.enabled && st.reason != null) {
            control.toolTipText = plainTip(st.reason)
            control.accessibleDescription(st.reason)
        } else {
            // the control's OWN earlier tooltip, already made plain where it was set (plain() twice
            // would show an escaped value's entities)
            control.setToolTipText(baseTooltip)
            control.getAccessibleContext().accessibleDescription = null
        }
        return st
    }
}

/**
 * A row of action buttons that overflows (§B4): when they do not all fit in the width it is given,
 * `ActionTree.overflowSplit` decides which stay inline (primaries first) and the rest go into a
 * "More ▾" menu button. Hidden buttons take no room. Unmeasured (no width yet) → everything inline.
 */
class ActionBar(
    private val ctx: AppContext,
    private val nodes: List<JsonNode>,
    private val controls: List<JComponent>,
    private val listingId: String?,
    private val gap: Int,
) : javax.swing.JPanel() {

    private var more: JButton? = null
    private var overflow: List<JsonNode> = emptyList()

    init {
        layout = BarLayout()
        isOpaque = false
        controls.forEach { add(it) }
    }

    /** The "More ▾" trigger, created the first time something overflows. */
    private fun moreButton(): JButton = more ?: object : JButton("More ▾") {
        override fun getMaximumSize(): Dimension = preferredSize
    }.also { b ->
        b.accessibleName("More actions")
        b.addActionListener {
            val menu = ActionMenus.popup("More actions", overflow, ctx.actionScope(listingId), ActionMenus.pressing(ctx))
            b.putClientProperty(ActionMenus.MORE_MENU, menu)
            menu.show(b, 0, b.height)
        }
        more = b
        add(b)
    }

    /** The [capacity] the given [width] allows, by the controls' preferred widths. */
    private fun plan(width: Int): Pair<Set<JsonNode>, List<JsonNode>> {
        val scope = ctx.actionScope(listingId)
        val widthOf = java.util.IdentityHashMap<JsonNode, Int>()
        nodes.forEachIndexed { i, n -> widthOf[n] = controls[i].preferredSize.width }
        val shown = nodes.filter { ActionTree.hasVisibleContent(it, scope) }
        val all = shown.sumOf { widthOf[it] ?: 0 } + gap * maxOf(0, shown.size - 1)
        if (width <= 0 || all <= width) return shown.toIdentitySet() to emptyList()
        val moreWidth = (more ?: JButton("More ▾")).preferredSize.width
        for (cap in shown.size - 1 downTo 1) {
            val (inline, rest) = ActionTree.overflowSplit(nodes, cap, scope)
            val w = inline.sumOf { widthOf[it] ?: 0 } + gap * inline.size + moreWidth
            if (w <= width) return inline.toIdentitySet() to rest
        }
        return emptySet<JsonNode>() to shown
    }

    private fun List<JsonNode>.toIdentitySet(): Set<JsonNode> =
        java.util.Collections.newSetFromMap(java.util.IdentityHashMap<JsonNode, Boolean>()).also { it.addAll(this) }

    private inner class BarLayout : LayoutManager {
        override fun addLayoutComponent(name: String?, comp: Component?) = Unit
        override fun removeLayoutComponent(comp: Component?) = Unit

        override fun preferredLayoutSize(parent: Container): Dimension {
            val shown = controls.filter { it.isVisible || isHiddenByOverflow(it) }
            var w = 0
            var h = 0
            shown.forEachIndexed { i, c -> w += c.preferredSize.width + if (i > 0) gap else 0; h = maxOf(h, c.preferredSize.height) }
            val ins = parent.insets
            return Dimension(w + ins.left + ins.right, h + ins.top + ins.bottom)
        }

        override fun minimumLayoutSize(parent: Container): Dimension {
            val h = controls.maxOfOrNull { it.preferredSize.height } ?: 0
            return Dimension((more ?: JButton("More ▾")).preferredSize.width, h)
        }

        override fun layoutContainer(parent: Container) {
            val ins = parent.insets
            val (inline, rest) = plan(parent.width - ins.left - ins.right)
            overflow = rest
            val scope = ctx.actionScope(listingId)
            var x = ins.left
            val h = parent.height - ins.top - ins.bottom
            nodes.forEachIndexed { i, n ->
                val c = controls[i]
                val visible = ActionTree.hasVisibleContent(n, scope)
                val placed = inline.contains(n)
                c.putClientProperty(OVERFLOWED, visible && !placed)
                c.isVisible = placed
                if (placed) {
                    val d = c.preferredSize
                    c.setBounds(x, ins.top + (h - d.height) / 2, d.width, d.height)
                    x += d.width + gap
                }
            }
            if (rest.isNotEmpty()) {
                val m = moreButton()
                m.isVisible = true
                val d = m.preferredSize
                m.setBounds(x, ins.top + (h - d.height) / 2, d.width, d.height)
            } else {
                more?.isVisible = false
            }
        }
    }

    private fun isHiddenByOverflow(c: JComponent) = c.getClientProperty(OVERFLOWED) == true

    companion object {
        private const val OVERFLOWED = "mateu.overflowed"

        /** A bar of [buttons] rendered with [renderButton] for [listingId]'s selection. */
        fun of(ctx: AppContext, buttons: List<JsonNode>, listingId: String? = null): ActionBar {
            val controls = buttons.map { renderButton(ctx, it, listingId) }
            val bar = ActionBar(ctx, buttons, controls, listingId, JBUI.scale(JBGap))
            // a button that shows/hides with the state changes what fits
            ctx.registerLiveAction(bar) { bar.revalidate(); bar.repaint() }
            return bar
        }
    }
}
