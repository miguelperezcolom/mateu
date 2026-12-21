package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.openapi.ui.Splitter
import com.intellij.ui.IdeBorderFactory
import com.intellij.ui.components.JBTabbedPane
import com.intellij.util.ui.JBUI
import io.mateu.ijp.api.bool
import io.mateu.ijp.api.text
import java.awt.FlowLayout
import javax.swing.JComponent
import javax.swing.JPanel

/** VerticalLayout / Scroller / Container / Div / FullWidth → a vertical stack of children. */
fun renderVBox(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val gap = if (metadata.bool("spacing", true)) JBGap else 0
    val panel = verticalPanel(gap)
    val children = component.path("children")
    // horizontalAlignment END / CENTER: each child at its own width on that side (a totals column
    // aligned right) — every child was stretched to the left edge
    val align = when (metadata.text("horizontalAlignment").uppercase()) {
        "END", "RIGHT" -> java.awt.FlowLayout.RIGHT
        "CENTER" -> java.awt.FlowLayout.CENTER
        else -> null
    }
    // FullWidth stretches what it wraps across the row (a button keeps its own width elsewhere)
    val stretch = metadata.text("type") == "FullWidth"
    if (children.isArray) {
        children.forEachIndexed { i, child ->
            val rendered = r.render(child, state, data)
            val placed = when {
                stretch -> JPanel(java.awt.BorderLayout()).apply { isOpaque = false; add(rendered, java.awt.BorderLayout.CENTER) }
                align == null -> rendered
                else -> JPanel(java.awt.FlowLayout(align, 0, 0)).apply { isOpaque = false; add(rendered) }
            }
            panel.addStackedBetween(placed, gap, first = i == 0)
        }
    }
    if (metadata.bool("padding")) panel.border = JBUI.Borders.empty(JBGap * 2)
    // a Scroller with a height (`height: 9rem`) is a viewport of that height over its content
    if (metadata.text("type") == "Scroller") {
        cssPx(component.text("style"), "height")?.let { h ->
            return com.intellij.ui.components.JBScrollPane(panel).apply {
                val px = JBUI.scale(h)
                preferredSize = java.awt.Dimension(preferredSize.width, px)
                minimumSize = java.awt.Dimension(0, px)
                maximumSize = java.awt.Dimension(Int.MAX_VALUE, px)
                border = com.intellij.ui.IdeBorderFactory.createRoundedBorder()
                horizontalScrollBarPolicy = javax.swing.ScrollPaneConstants.HORIZONTAL_SCROLLBAR_NEVER
            }
        }
    }
    return panel
}

/** HorizontalLayout → a horizontal row of children. Children carrying flex bases in their style
 *  (`flex: 0 0 64%`, the zones layout) become top-anchored proportional columns; otherwise a
 *  simple left-aligned flow row (buttons etc.). */
fun renderHBox(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val gap = if (metadata.bool("spacing", true)) JBGap else 0
    val children = component.path("children").let { if (it.isArray) it.toList() else emptyList() }
    // the layout's `flexGrows` ([2, 1]) or a child's `flex-grow: N` are weights too (the 2:1 columns
    // fell back to a flow row at preferred widths)
    val grows = metadata.path("flexGrows").let { g -> if (g.isArray) g.map { it.asDouble(0.0) } else emptyList() }
    val specs = children.mapIndexed { i, child ->
        FlexSpec.of(child.text("style")) ?: grows.getOrNull(i)?.takeIf { it > 0 }?.let { FlexSpec(it * 100) }
            ?: FlexSpec.ofGrow(child.text("style"))
    }
    if (specs.any { it != null }) {
        val anyGrows = specs.any { (it?.weight ?: 0.0) > 0.0 }
        val row = JPanel(java.awt.GridBagLayout())
        row.isOpaque = false
        children.forEachIndexed { i, child ->
            val spec = specs[i]
            val fixedPx = spec?.fixedPx
            val gbc = java.awt.GridBagConstraints().apply {
                gridx = i
                gridy = 0
                // a child with no flex keeps its content width (CSS `flex: 0 1 auto` — a ✕ button beside a
                // `flex: 1` title was stretched to 122px), unless no child grows at all
                weightx = spec?.weight ?: if (anyGrows) 0.0 else 10.0
                weighty = 1.0
                // Preferred height anchored NORTH: every column starts at the top of the row
                // (the wire even says so: align-items: flex-start).
                fill = java.awt.GridBagConstraints.HORIZONTAL
                anchor = when (metadata.text("verticalAlignment").uppercase()) {
                    "CENTER" -> java.awt.GridBagConstraints.CENTER
                    "END", "BOTTOM" -> java.awt.GridBagConstraints.SOUTH
                    else -> java.awt.GridBagConstraints.NORTH
                }
                insets = JBUI.insets(0, if (i == 0) 0 else gap, 0, 0)
            }
            val rendered = r.render(child, state, data)
            val column: JComponent = if (fixedPx != null) FixedWidth(JBUI.scale(fixedPx), rendered) else rendered
            // D-21: a column's CSS side rule (the RAIL wizard's `border-left` + `padding-left`)
            SideRule.of(child.text("style"))?.let { rule -> 
                column.border = column.border?.let { javax.swing.BorderFactory.createCompoundBorder(rule.border(), it) } ?: rule.border()
            }
            row.add(column, gbc)
        }
        return row
    }
    val row = JPanel(FlushFlowLayout(JBUI.scale(gap)))
    row.isOpaque = false
    for (child in children) row.add(r.render(child, state, data))
    return row
}

/**
 * A child's CSS `flex` in a row, as GridBag terms. `flex: G S NN%` weighs NN (the zones'
 * percentages); `flex: G` / `flex: G S <length>` with G > 0 grows with weight G; `flex: 0 0 <len>`
 * is a FIXED column of that width. Only the percentage form was read: the RAIL wizard's
 * `flex: 1` form beside its `flex: 0 0 15rem` rail fell back to equal weights at preferred
 * widths, and the form shrank to a 130px column at the far left.
 */
data class FlexSpec(val weight: Double, val fixedPx: Int? = null) {
    companion object {
        private val FLEX = Regex("""(?:^|;)\s*flex:\s*([^;]+)""")
        private val LENGTH = Regex("""^(\d+(?:\.\d+)?)(px|rem|em)$""")

        private val PERCENT = Regex("""(\d+(?:\.\d+)?)%""")

        private val FLEX_GROW = Regex("""(?:^|;)\s*flex-grow:\s*(\d+(?:\.\d+)?)""")

        /** `flex-grow: N` (N > 0) as a weight; null when absent. */
        fun ofGrow(style: String): FlexSpec? =
            FLEX_GROW.find(style)?.groupValues?.get(1)?.toDoubleOrNull()?.takeIf { it > 0 }?.let { FlexSpec(it * 100) }

        fun of(style: String): FlexSpec? {
            val value = FLEX.find(style)?.groupValues?.get(1)?.trim() ?: return null
            val parts = value.split(Regex("\\s+"))
            val grow = parts.getOrNull(0)?.toDoubleOrNull() ?: return null
            // a percentage basis, bare or inside calc() (the zones: `calc(64% - var(--gap))`), weighs it
            PERCENT.find(value)?.groupValues?.get(1)?.toDoubleOrNull()?.let { return FlexSpec(it) }
            val basis = parts.getOrNull(2) ?: parts.getOrNull(1)?.takeUnless { it.toDoubleOrNull() != null }
            val px = basis?.let { LENGTH.matchEntire(it) }?.let { m ->
                val n = m.groupValues[1].toDouble()
                (if (m.groupValues[2] == "px") n else n * 16).toInt()
            }
            return if (grow <= 0.0 && px != null) FlexSpec(0.0, px) else FlexSpec(grow.coerceAtLeast(0.01) * 100)
        }
    }
}

/**
 * A column's divider from its CSS: `border-left` / `border-right` (a width > 0) and the
 * `padding-left` / `padding-right` that keep the content off it. The RAIL wizard's rail is
 * `border-left: 1px solid …; padding-left: 1.5rem` — without it the rail floated beside the form
 * with no edge (D-21). The colour is the THEME's divider, never the CSS one (a Lumo variable).
 */
data class SideRule(val leftPx: Int, val rightPx: Int, val padLeftPx: Int, val padRightPx: Int) {
    fun border(): javax.swing.border.Border = javax.swing.BorderFactory.createCompoundBorder(
        JBUI.Borders.customLine(com.intellij.ui.JBColor.border(), 0, leftPx, 0, rightPx),
        JBUI.Borders.empty(0, padLeftPx, 0, padRightPx),
    )

    companion object {
        private fun prop(style: String, name: String) =
            Regex("""(?:^|;)\s*$name:\s*([^;]+)""").find(style)?.groupValues?.get(1)?.trim()

        private fun px(length: String?): Int {
            val m = Regex("""^(\d+(?:\.\d+)?)(px|rem|em)?$""").matchEntire(length?.trim() ?: return 0) ?: return 0
            val n = m.groupValues[1].toDouble()
            return (if (m.groupValues[2] == "rem" || m.groupValues[2] == "em") n * 16 else n).toInt()
        }

        /** `border-left: 1px solid x` → 1; `none` / `0` / absent → 0. */
        private fun borderWidth(value: String?): Int {
            if (value == null || value.startsWith("none")) return 0
            return value.split(Regex("\\s+")).firstNotNullOfOrNull { part -> px(part).takeIf { it > 0 } } ?: 0
        }

        /** The side rule of [style], or null when it draws no side border. */
        fun of(style: String): SideRule? {
            val left = borderWidth(prop(style, "border-left"))
            val right = borderWidth(prop(style, "border-right"))
            if (left == 0 && right == 0) return null
            return SideRule(left, right, px(prop(style, "padding-left")), px(prop(style, "padding-right")))
        }
    }
}

/** Lays its child out at exactly [width] (a `flex: 0 0 <len>` column). */
private class FixedWidth(private val width: Int, child: JComponent) : JPanel(java.awt.BorderLayout()) {
    init {
        isOpaque = false
        add(child, java.awt.BorderLayout.CENTER)
    }
    override fun getPreferredSize() = java.awt.Dimension(width, super.getPreferredSize().height)
    override fun getMinimumSize() = java.awt.Dimension(width, super.getMinimumSize().height)
}

/** TabLayout → a [JBTabbedPane]; each child is a tab (label from its metadata, body = its children). */
/**
 * A tabbed pane as tall as its SELECTED tab (plus the tab strip), like a web tab sheet: a Swing
 * tabbed pane asks for the height of its TALLEST tab, so a short code sample sat over a band of
 * blank space as tall as the longest sample of the entry. Switching tab re-lays the page out.
 */
internal class SelectedHeightTabbedPane : JBTabbedPane() {
    init {
        addChangeListener { revalidate(); repaint() }
    }

    override fun getPreferredSize(): java.awt.Dimension {
        val full = super.getPreferredSize()
        val selected = selectedComponent ?: return full
        val tallest = (0 until tabCount).maxOfOrNull { getComponentAt(it)?.preferredSize?.height ?: 0 } ?: 0
        return java.awt.Dimension(full.width, (full.height - tallest + selected.preferredSize.height).coerceAtLeast(0))
    }
}

fun renderTabs(r: ComponentRenderer, component: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val tabs = SelectedHeightTabbedPane()
    val children = component.path("children").let { if (it.isArray) it.toList() else emptyList() }
    val keys = children.map { it.path("metadata").text("routeKey").ifBlank { null } }
    // `lazy` (@Tab(load = ON_OPEN), design A5): the body is built the first time the tab is shown
    val lazy = io.mateu.ijp.state.LazyPanels(children.map { it.path("metadata").bool("lazy") })
    val scope = r.scope()
    val bodies = ArrayList<JPanel>()
    fun build(i: Int) {
        val body = bodies[i]
        val inner = children[i].path("children")
        r.within(scope) {
            r.withinTabKey(keys[i]) {
                if (inner.isArray) for (child in inner) body.addStacked(r.render(child, state, data), JBGap)
            }
        }
        body.revalidate()
        body.repaint()
    }
    for ((i, tab) in children.withIndex()) {
        val label = tab.path("metadata").text("label", "Tab ${i + 1}")
        val body = verticalPanel()
        bodies += body
        if (lazy.isBuilt(i)) build(i)
        // its badge (a count, a warning sign), in the tone its page gives the tab
        val badge = tabBadgeText(tab.path("metadata").text("badge"), tab.path("metadata").text("tone"))
        tabs.addTab(plain(if (badge.isEmpty()) label else "$label  $badge"), body)
        headerTone(tab.path("metadata").text("tone"))?.let { tabs.setForegroundAt(i, ToneColors.text(it)) }
    }
    tabs.addChangeListener { if (lazy.select(tabs.selectedIndex)) build(tabs.selectedIndex) }
    // Initial tab: the one the route names (tab keys are a suffix of the record level, this strip
    // reached through its ancestors' keys), else the one the wire marks `active` (the server marks
    // every strip on a deep link's path), else the first — conformance/client/tab-paths.json.
    val initial = TabPaths.initialIndex(
        r.ctx.currentRoute, r.enclosingTabKeys(), keys, children.map { it.path("metadata").bool("active") },
    )
    if (initial in 0 until tabs.tabCount) tabs.selectedIndex = initial
    // the tab shown first is built now, lazy or not (selecting index 0 again fires no change)
    if (lazy.select(tabs.selectedIndex)) build(tabs.selectedIndex)
    // Selecting a keyed tab makes it the route (the web pushes its URL): the full tab path, this
    // strip's ancestors' keys before its own — a reload, a bookmark or the next action reopens it.
    if (keys.any { it != null }) {
        val ancestors = r.enclosingTabKeys()
        tabs.addChangeListener {
            val key = keys.getOrNull(tabs.selectedIndex) ?: return@addChangeListener
            val current = r.ctx.currentRoute
            val path = TabPaths.tabPathRoute(current, ancestors, keys, key)
            // keep the route's own spelling (a mount-relative route has no leading slash)
            val route = if (current.startsWith("/")) path else path.removePrefix("/")
            if (route != r.ctx.currentRoute) r.ctx.currentRoute = route
        }
    }
    // Access keys: switching tab changes which buttons are showing — re-assign the screen's letters.
    if (r.ctx.session.accessKeys) tabs.addChangeListener { AccessKeys.scheduleRefreshFrom(tabs) }
    return tabs
}

/**
 * AccordionLayout → panels with a ▸ / ▾ summary, ONE open at a time: the panel the wire marks
 * `active`, or none (a folded "More options" of layout inference starts closed) — the web's
 * vaadin-accordion contract. Every panel used to be drawn open, so folded options showed expanded.
 */
fun renderAccordion(r: ComponentRenderer, component: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val panel = verticalPanel(0)
    val children = component.path("children").let { if (it.isArray) it.toList() else emptyList() }
    val opened = intArrayOf(children.indexOfFirst { it.path("metadata").bool("active") })
    val bodies = ArrayList<JComponent>()
    val toggles = ArrayList<javax.swing.JButton>()
    fun sync() {
        bodies.forEachIndexed { i, body -> body.isVisible = i == opened[0] }
        toggles.forEachIndexed { i, t ->
            val label = children[i].path("metadata").text("label")
            t.text = plain((if (i == opened[0]) "▾ " else "▸ ") + label)
            t.accessibleContext.accessibleName = label
            t.getAccessibleContext().accessibleDescription = if (i == opened[0]) "Expanded" else "Collapsed"
        }
        AccordionStack.refit(panel)
    }
    children.forEachIndexed { i, p ->
        val meta = p.path("metadata")
        val toggle = javax.swing.JButton().apply {
            isBorderPainted = false
            isContentAreaFilled = false
            horizontalAlignment = javax.swing.SwingConstants.LEADING
            font = font.deriveFont(java.awt.Font.BOLD)
            isEnabled = !meta.bool("disabled")
            border = JBUI.Borders.empty(6, 2)
        }
        toggle.addActionListener {
            opened[0] = if (opened[0] == i) -1 else i
            sync()
        }
        val body = verticalPanel()
        body.border = JBUI.Borders.empty(0, 14, 8, 0)
        val inner = p.path("children")
        if (inner.isArray) for (child in inner) body.addStacked(r.render(child, state, data), JBGap)
        val section = verticalPanel(0)
        section.border = JBUI.Borders.customLineBottom(com.intellij.ui.JBColor.border())
        section.addStacked(toggle, 0)
        section.addStacked(body, 0)
        // A rejected save reveals its field: RevealInvalid opens this panel when the field is in it.
        body.putClientProperty(RevealInvalid.REVEAL, Runnable { if (opened[0] != i) { opened[0] = i; sync() } })
        toggles += toggle
        bodies += body
        panel.addStacked(section, 0)
    }
    sync()
    return panel
}

/** Re-lays a stack of accordion sections out after a panel opened or closed (StackLayout reads live heights). */
internal object AccordionStack {
    fun refit(c: java.awt.Container) {
        c.revalidate()
        c.repaint()
    }
}

/** SplitLayout → a [JBSplitter] (2 children); more than two are stacked vertically as a fallback. */
fun renderSplit(r: ComponentRenderer, component: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val children = (component.path("children")).let { if (it.isArray) it.toList() else emptyList() }
    return when (children.size) {
        0 -> JPanel()
        1 -> r.render(children[0], state, data)
        2 -> Splitter(false, 0.5f).apply {
            firstComponent = r.render(children[0], state, data)
            secondComponent = r.render(children[1], state, data)
        }
        else -> {
            val panel = verticalPanel()
            for (child in children) panel.addStacked(r.render(child, state, data), JBGap)
            panel
        }
    }
}
