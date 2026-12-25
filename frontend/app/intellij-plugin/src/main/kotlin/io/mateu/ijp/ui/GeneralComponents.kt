package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.openapi.ui.Splitter
import com.intellij.ui.IdeBorderFactory
import com.intellij.ui.components.ActionLink
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBList
import com.intellij.ui.components.JBScrollPane
import com.intellij.ui.components.JBTextField
import com.intellij.ui.table.JBTable
import com.intellij.util.ui.JBUI
import com.intellij.util.ui.UIUtil
import io.mateu.ijp.api.bool
import io.mateu.ijp.api.text
import io.mateu.ijp.state.AppContext
import io.mateu.ijp.state.AppSession
import io.mateu.ijp.state.Expressions
import java.awt.BorderLayout
import java.awt.CardLayout
import java.awt.Color
import java.awt.Dimension
import java.awt.FlowLayout
import java.awt.Font
import java.awt.GridLayout
import java.awt.event.MouseAdapter
import java.awt.event.MouseEvent
import javax.swing.BorderFactory
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JMenu
import javax.swing.JMenuItem
import javax.swing.JPanel
import javax.swing.JPopupMenu
import javax.swing.SwingConstants
import javax.swing.SwingUtilities
import javax.swing.table.DefaultTableModel

/*
 * The wire types that used to fall through to "Unsupported component" — layouts (master-detail,
 * carousel, board, content, responsive grid), navigation (breadcrumbs, menu bar, context menu,
 * directory), display (grid, virtual list, avatar(s), icon, details, tooltip, notification, result,
 * not-found, cookie consent, element), conversation (chat, message list/input), editors shown
 * read-only (BPMN; workflow and form editor are editable, DefinitionEditors.kt), overlays met inline (dialog, drawer, confirm dialog) and
 * the micro-frontend island. Every interactive control gets an accessible name (a bare JComponent
 * has a NULL AccessibleContext — only concrete Swing classes are named here).
 */

private fun JsonNode.items(): List<JsonNode> = if (isArray) toList() else emptyList()

private fun kids(component: JsonNode): List<JsonNode> = component.path("children").items()

private fun renderAll(r: ComponentRenderer, nodes: List<JsonNode>, state: JsonNode, data: JsonNode): JPanel =
    verticalPanel().also { p -> nodes.forEach { p.addStacked(r.render(it, state, data), JBGap) } }

private fun muted(text: String, smaller: Boolean = true) = JBLabel(plain(text)).apply {
    foreground = UIUtil.getContextHelpForeground()
    if (smaller) font = font.deriveFont(font.size2D * 0.9f)
}

/** Run a menu option like the navigator does: its action, else its route. */
private fun openMenuOption(ctx: AppContext, item: JsonNode) {
    val actionId = item.text("actionId")
    val route = item.text("route").ifBlank { item.text("path") }
    when {
        actionId.isNotBlank() && route.isBlank() -> ctx.runAction(actionId, null)
        ctx.session.openViewHandler != null && route.isNotBlank() ->
            ctx.session.openViewHandler?.invoke(item.text("label"), route, item.text("consumedRoute"), item.text("serverSideType"), actionId.ifBlank { null })
        route.isNotBlank() -> ctx.navigate(route, item.text("consumedRoute"), item.text("serverSideType").ifBlank { null }, actionId)
    }
}

// ── layouts ────────────────────────────────────────────────────────────────────────────────

/** MasterDetailLayout: children[0] = master, children[1] = detail (optional) → a splitter. */
fun renderMasterDetail(r: ComponentRenderer, component: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val children = kids(component)
    if (children.size < 2) return renderAll(r, children, state, data)
    // orientation vertical: the detail BELOW the master (Splitter(vertical = true))
    val vertical = component.path("metadata").text("orientation").equals("vertical", ignoreCase = true)
    return Splitter(vertical, 0.4f).apply {
        firstComponent = r.render(children[0], state, data)
        secondComponent = r.render(children[1], state, data)
    }
}

/** CarouselLayout: one slide at a time (children), ‹ › buttons, "n / total", dots as a label. */
fun renderCarousel(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val slides = kids(component)
    val cards = CardLayout()
    val deck = JPanel(cards).apply { isOpaque = false }
    slides.forEachIndexed { i, s -> deck.add(r.render(s, state, data), "s$i") }
    if (slides.size <= 1) return deck
    var current = metadata.path("selected").asInt(0).coerceIn(0, slides.size - 1)
    val loop = metadata.bool("loop", true)
    val counter = JBLabel()
    val prev = JButton("‹").accessibleName("Previous slide")
    val next = JButton("›").accessibleName("Next slide")
    fun show(i: Int) {
        current = i
        cards.show(deck, "s$i")
        counter.text = "${i + 1} / ${slides.size}"
        prev.isEnabled = loop || i > 0
        next.isEnabled = loop || i < slides.size - 1
    }
    prev.addActionListener { show(if (current == 0) slides.size - 1 else current - 1) }
    next.addActionListener { show((current + 1) % slides.size) }
    val nav = JPanel(FlowLayout(FlowLayout.CENTER, JBUI.scale(8), 0)).apply {
        isOpaque = false
        add(prev); add(counter); add(next)
    }
    show(current)
    return JPanel(BorderLayout()).apply {
        isOpaque = false
        add(deck, BorderLayout.CENTER)
        add(nav, if (metadata.bool("alt")) BorderLayout.NORTH else BorderLayout.SOUTH)
        accessibleName("Carousel")
    }
}

/** BoardLayout → rows stacked; BoardLayoutRow → equal columns; BoardLayoutItem → its content. */
fun renderBoard(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent =
    when (metadata.text("type")) {
        "BoardLayoutRow" -> {
            // the row's items share its width by their boardCols (an item can span several columns)
            val items = kids(component).ifEmpty { metadata.path("content").items() }
            JPanel(java.awt.GridBagLayout()).apply {
                isOpaque = false
                items.forEachIndexed { i, item ->
                    add(r.render(item, state, data), java.awt.GridBagConstraints().apply {
                        gridx = i
                        gridy = 0
                        weightx = item.path("metadata").path("boardCols").asDouble(1.0).takeIf { it > 0 } ?: 1.0
                        fill = java.awt.GridBagConstraints.BOTH
                        anchor = java.awt.GridBagConstraints.NORTHWEST
                        insets = JBUI.insets(0, 0, 0, if (i < items.size - 1) JBGap else 0)
                    })
                }
            }
        }
        "BoardLayoutItem" -> renderAll(r, kids(component).ifEmpty { metadata.path("content").items() }, state, data)
        else -> renderAll(r, kids(component).ifEmpty { metadata.path("rows").items() }, state, data)
    }

/** ContentLayout: slotted `main-*` centre, `aside-*` start/end column, `footer-*` below. */
fun renderContentLayout(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    fun region(prefix: String) = kids(component).filter { it.text("slot").startsWith(prefix) }
    val main = region("main-")
    val aside = region("aside-")
    val footer = region("footer-")
    val unslotted = kids(component).filter { it.text("slot").isBlank() }
    val panel = JPanel(BorderLayout(JBUI.scale(JBGap), JBUI.scale(JBGap))).apply { isOpaque = false }
    panel.add(renderAll(r, main + unslotted, state, data), BorderLayout.CENTER)
    if (aside.isNotEmpty()) {
        val side = renderAll(r, aside, state, data)
        side.preferredSize = Dimension(remPx(metadata.text("asideWidth"), 288), side.preferredSize.height)
        panel.add(side, if (metadata.text("asidePosition") == "start") BorderLayout.WEST else BorderLayout.EAST)
    }
    if (footer.isNotEmpty()) panel.add(renderAll(r, footer, state, data), BorderLayout.SOUTH)
    return panel
}

/** ResponsiveGrid: children on a grid with as many columns as `gridTemplateColumns` declares. */
fun renderResponsiveGrid(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    // the CSS tracks and named areas (ResponsiveGrids); rows sized to their own content (IJ-06)
    return renderResponsiveGridTracks(r, kids(component), metadata, state, data)
}

/** Columns in a CSS grid-template-columns value: `repeat(3, 1fr)` → 3, `2fr 1fr` → 2, blank → 2. */
internal fun gridColumnCount(template: String): Int {
    val t = template.trim()
    if (t.isBlank()) return 2
    Regex("repeat\\(\\s*(\\d+)").find(t)?.let { return it.groupValues[1].toInt() }
    if (t.startsWith("repeat(")) return 3 // auto-fit/auto-fill: a sensible desktop default
    var depth = 0
    var count = 0
    var inToken = false
    for (c in t) {
        when {
            c == '(' -> { depth++; if (!inToken) { inToken = true; count++ } }
            c == ')' -> depth--
            c.isWhitespace() && depth == 0 -> inToken = false
            !inToken -> { inToken = true; count++ }
        }
    }
    return count.coerceAtLeast(1)
}

/**
 * FormItem: its children (label + control) as one item of the form, filling the item's width — a
 * flow row sized the field to its preferred width (a 62px "Invoice to").
 */
fun renderFormItem(r: ComponentRenderer, component: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val panel = verticalPanel(2)
    kids(component).forEachIndexed { i, child -> panel.addStackedBetween(r.render(child, state, data), 2, first = i == 0) }
    return panel
}

/** A Tab / AccordionPanel met outside its container: a titled group of its children. */
fun renderTitledChildren(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent =
    renderAll(r, kids(component), state, data).apply {
        border = IdeBorderFactory.createTitledBorder(plain(metadata.text("label")), false)
    }

// ── navigation ─────────────────────────────────────────────────────────────────────────────

/** Breadcrumbs: linked trail, then the current item in bold. */
fun renderBreadcrumbs(ctx: AppContext, metadata: JsonNode): JComponent {
    val row = JPanel(FlowLayout(FlowLayout.LEFT, JBUI.scale(4), 0)).apply { isOpaque = false }
    val crumbs = metadata.path("breadcrumbs").items()
    crumbs.forEachIndexed { i, b ->
        if (i > 0) row.add(muted("›", smaller = false))
        val link = b.text("link")
        row.add(if (link.isNotBlank()) ActionLink(plain(b.text("text"))) { ctx.navigate(link, "", null, "") } else JBLabel(plain(b.text("text"))))
    }
    val current = metadata.text("currentItemText")
    if (current.isNotBlank()) {
        if (crumbs.isNotEmpty()) row.add(muted("›", smaller = false))
        row.add(JBLabel(plain(current)).apply { font = font.deriveFont(Font.BOLD) })
    }
    return row.accessibleName("Breadcrumbs")
}

private fun menuItemsOf(ctx: AppContext, options: List<JsonNode>, add: (JComponent) -> Unit) {
    for (o in options) {
        if (o.bool("separator")) {
            add(JPopupMenu.Separator())
            continue
        }
        val subs = o.path("submenus").items()
        if (subs.isNotEmpty()) {
            val menu = JMenu(plain(o.text("label")))
            menuItemsOf(ctx, subs) { menu.add(it) }
            add(menu)
        } else {
            add(JMenuItem(plain(o.text("label"))).apply {
                isEnabled = !o.bool("disabled")
                addActionListener { openMenuOption(ctx, o) }
            })
        }
    }
}

/**
 * MenuBar: a row of buttons — a group opens its entries in a popup (submenus nest), a leaf runs its
 * action / opens its route. Buttons rather than a nested JMenuBar: a menu bar inside a tool window
 * or editor tab is not an IDE idiom, and it fights the frame's own main menu for mnemonics.
 */
fun renderMenuBar(ctx: AppContext, metadata: JsonNode): JComponent {
    val row = JPanel(FlowLayout(FlowLayout.LEFT, JBUI.scale(4), 0)).apply { isOpaque = false }
    for (o in metadata.path("options").items()) {
        if (o.bool("separator")) continue
        val subs = o.path("submenus").items()
        val button = JButton(plain(if (subs.isEmpty()) o.text("label") else o.text("label") + " ▾"))
        button.isEnabled = !o.bool("disabled")
        button.accessibleName(o.text("label"))
        if (subs.isEmpty()) {
            button.addActionListener { openMenuOption(ctx, o) }
        } else {
            val popup = JPopupMenu()
            menuItemsOf(ctx, subs) { popup.add(it) }
            button.addActionListener { popup.show(button, 0, button.height) }
        }
        row.add(button)
    }
    return row.accessibleName("Menu bar")
}

/** ContextMenu: the wrapped component with a popup (right click, or left click when asked). */
fun renderContextMenu(r: ComponentRenderer, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val wrapped = r.render(metadata.path("wrapped"), state, data)
    val popup = JPopupMenu()
    menuItemsOf(r.ctx, metadata.path("menu").items()) { popup.add(it) }
    wrapped.componentPopupMenu = popup
    if (metadata.bool("activateOnLeftClick")) {
        wrapped.addMouseListener(object : MouseAdapter() {
            override fun mouseClicked(e: MouseEvent) {
                if (SwingUtilities.isLeftMouseButton(e)) popup.show(e.component, e.x, e.y)
            }
        })
    }
    wrapped.toolTipText = wrapped.toolTipText ?: "Right-click for options"
    return wrapped
}

/** Directory: a sitemap of the menu — group headers and their leaves as links. */
fun renderDirectory(ctx: AppContext, metadata: JsonNode): JComponent {
    val panel = verticalPanel(4)
    fun addAll(items: List<JsonNode>, depth: Int) {
        for (o in items) {
            if (o.bool("separator")) continue
            val subs = o.path("submenus").items()
            if (subs.isNotEmpty()) {
                panel.addStacked(JBLabel(plain(o.text("label"))).apply {
                    font = font.deriveFont(Font.BOLD)
                    border = JBUI.Borders.emptyLeft(depth * 12)
                }, 6)
                addAll(subs, depth + 1)
            } else {
                panel.addStacked(ActionLink(plain(o.text("label"))) { openMenuOption(ctx, o) }.apply {
                    border = JBUI.Borders.emptyLeft(depth * 12)
                }, 2)
                o.text("description").takeIf { it.isNotBlank() }?.let {
                    panel.addStacked(muted(it).apply { border = JBUI.Borders.emptyLeft(depth * 12) }, 0)
                }
            }
        }
    }
    addAll(metadata.path("menu").items(), 0)
    return panel.accessibleName("Directory")
}

// ── display ────────────────────────────────────────────────────────────────────────────────

/** Rows of a Grid / VirtualList: the data fragment for its id, its own page, or its state value. */
private fun pageRows(component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): List<JsonNode> {
    val id = component.text("id")
    val fromData = if (id.isNotBlank()) data.path(id).path("page").path("content") else null
    if (fromData != null && fromData.isArray) return fromData.toList()
    val own = metadata.path("page").path("content")
    if (own.isArray && !own.isEmpty) return own.toList()
    val fromState = if (id.isNotBlank()) state.path(id) else null
    return if (fromState != null && fromState.isArray) fromState.toList() else emptyList()
}

private fun cellText(v: JsonNode): String = when {
    v.isMissingNode || v.isNull -> ""
    v.isValueNode -> v.asText()
    v.has("label") -> v.text("label")
    v.has("text") -> v.text("text")
    else -> v.toString()
}

/**
 * Grid (the simple, non-CRUD table): GridColumn children of `content` × page rows, read-only; a
 * column group becomes its columns headed "Group · Column" ([ColumnGroups]). Each column keeps its
 * width / alignment / formatting ([GridTables]); a `tree` grid shows its rows' `children` under a
 * ▸ / ▾ toggle in the first column; a column with an `actionId` runs it with the row.
 */
fun renderGrid(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val columns = metadata.leafColumns("content").map { it.path("metadata").takeIf { m -> m.isObject } ?: it }
        .filter { it.text("type", "GridColumn") == "GridColumn" }
    val rows = pageRows(component, metadata, state, data)
    val ids = columns.map { it.text("id") }.ifEmpty { rows.firstOrNull()?.fieldNames()?.asSequence()?.toList() ?: emptyList() }
    val labels = if (columns.isNotEmpty()) columns.map { it.text("label", it.text("id")) } else ids
    val tree = metadata.bool("tree")
    val expanded = HashSet<String>()
    var shown: List<GridTables.ShownRow> = emptyList()
    val model = object : DefaultTableModel(labels.toTypedArray(), 0) {
        override fun isCellEditable(row: Int, column: Int) = false
    }
    val emptyColumn = com.fasterxml.jackson.databind.node.MissingNode.getInstance()
    fun fill() {
        shown = if (tree) GridTables.flatten(rows, expanded) else rows.mapIndexed { i, row -> GridTables.ShownRow(row, 0, "$i", false) }
        model.rowCount = 0
        shown.forEach { s ->
            model.addRow(ids.mapIndexed { c, id ->
                val text = GridTables.cellText(s.row.path(id), columns.getOrNull(c) ?: emptyColumn)
                if (tree && c == 0) GridTables.treeCellText(s, text, s.key in expanded) else text
            }.toTypedArray())
        }
    }
    fill()
    val table = JBTable(model).plainCells().apply {
        setShowGrid(metadata.bool("columnBorders"))
        emptyText.text = "No data."
        accessibleName(component.text("id").ifBlank { if (tree) "Tree grid" else "Grid" })
        tableHeader.reorderingAllowed = false
    }
    val stripes = metadata.bool("rowStripes")
    val aligns = columns.map { ColumnAlign.of(it.text("dataType"), it.text("stereotype"), it.text("align")) }
    for (i in 0 until table.columnCount) {
        val meta = columns.getOrNull(i)
        table.columnModel.getColumn(i).cellRenderer =
            GridCellRenderer(aligns.getOrElse(i) { ColumnAlign.Align.START }, stripes, meta?.text("actionId")?.isNotBlank() == true)
    }
    ColumnAlign.alignHeaders(table) { modelCol -> aligns.getOrElse(modelCol) { ColumnAlign.Align.START } }
    if (columns.isNotEmpty()) GridTables.applyWidths(table, columns)
    if (metadata.bool("compact")) table.rowHeight = JBUI.scale(22)
    val scroll = JBScrollPane(table)
    fun resize() {
        val visible = shown.size.coerceIn(3, 15)
        scroll.fixedHeight(table.rowHeight * visible + JBUI.scale(30))
        scroll.revalidate()
    }
    resize()
    table.addMouseListener(object : java.awt.event.MouseAdapter() {
        override fun mouseClicked(e: java.awt.event.MouseEvent) {
            val row = table.rowAtPoint(e.point).takeIf { it >= 0 } ?: return
            val col = table.convertColumnIndexToModel(table.columnAtPoint(e.point)).takeIf { it >= 0 } ?: return
            val s = shown.getOrNull(table.convertRowIndexToModel(row)) ?: return
            if (tree && col == 0 && s.hasChildren) {
                if (!expanded.remove(s.key)) expanded.add(s.key)
                fill(); resize()
                return
            }
            val actionId = columns.getOrNull(col)?.text("actionId").orEmpty()
            if (actionId.isNotBlank()) {
                @Suppress("UNCHECKED_CAST")
                r.ctx.runAction(actionId, r.ctx.mapper.convertValue(s.row, Map::class.java) as Map<String, Any?>)
            }
        }
    })
    // the keyboard twin of the toggle: Right expands, Left collapses the selected row
    if (tree) table.addKeyListener(object : java.awt.event.KeyAdapter() {
        override fun keyPressed(e: java.awt.event.KeyEvent) {
            val s = shown.getOrNull(table.selectedRow) ?: return
            val selected = table.selectedRow
            val changed = when (e.keyCode) {
                java.awt.event.KeyEvent.VK_RIGHT -> s.hasChildren && expanded.add(s.key)
                java.awt.event.KeyEvent.VK_LEFT -> expanded.remove(s.key)
                else -> false
            }
            if (changed) { fill(); resize(); table.setRowSelectionInterval(selected, selected); e.consume() }
        }
    })
    return scroll
}

/** VirtualList: the rows as a list, one line each (the row's text/label, else its first values). */
fun renderVirtualList(component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val rows = pageRows(component, metadata, state, data).map { row ->
        when {
            row.isValueNode -> row.asText()
            row.has("text") || row.has("label") -> cellText(row)
            else -> row.properties().asSequence().take(3).map { cellText(it.value) }.filter { it.isNotBlank() }.joinToString(" · ")
        }
    }
    val list = JBList(rows).apply { cellRenderer = plainItems(cellRenderer); emptyText.text = "No items."; accessibleName("List") }
    return JBScrollPane(list).fixedHeight(JBUI.scale(24) * rows.size.coerceIn(3, 15))
}

/**
 * Avatar: a round badge with initials (from `abbreviation`, else the name); the name as tooltip. An
 * `image` (data URI or url, SVG included; a root-relative one against the app's [baseUrl]) is
 * painted in the circle instead of the initials — a remote one loaded off the EDT.
 */
fun renderAvatar(metadata: JsonNode, baseUrl: String? = null): JComponent {
    val name = metadata.text("name")
    val initials = metadata.text("abbreviation").ifBlank {
        name.split(Regex("\\s+")).filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1).uppercase() }
    }.ifBlank { "?" }
    val avatar = AvatarLabel(initials, avatarColor(name.ifBlank { initials })).apply {
        toolTipText = plainTip(name.ifBlank { null })
        accessibleName(name.ifBlank { initials })
    }
    val image = metadata.text("image").trim().let { if (it.isEmpty() || it.startsWith("data:")) it else io.mateu.ijp.api.Urls.resolve(baseUrl, it) }
    if (image.startsWith("data:")) {
        avatar.picture = readImageSource(image)
    } else if (isRemoteImage(image)) {
        Thread {
            val img = readImageSource(image)
            if (img != null) javax.swing.SwingUtilities.invokeLater { avatar.picture = img }
        }.apply { isDaemon = true; this.name = "mateu-avatar" }.start()
    }
    return avatar
}

/** AvatarGroup: the first `maxItemsVisible` avatars, then "+N". */
fun renderAvatarGroup(metadata: JsonNode, baseUrl: String? = null): JComponent {
    val avatars = metadata.path("avatars").items()
    val max = metadata.path("maxItemsVisible").asInt(0).let { if (it <= 0) avatars.size else it }
    val row = JPanel(FlowLayout(FlowLayout.LEFT, JBUI.scale(2), 0)).apply { isOpaque = false }
    avatars.take(max).forEach { row.add(renderAvatar(it, baseUrl)) }
    if (avatars.size > max) row.add(muted("+${avatars.size - max}", smaller = false))
    return row.accessibleName(avatars.joinToString(", ") { it.text("name") }.ifBlank { "Avatars" })
}

private class AvatarLabel(text: String, private val fill: Color) : JBLabel(plain(text), SwingConstants.CENTER) {
    init {
        foreground = Color.WHITE
        font = font.deriveFont(Font.BOLD, font.size2D * 0.85f)
        val d = JBUI.scale(28)
        preferredSize = Dimension(d, d)
        minimumSize = preferredSize
    }

    /** The avatar's image, painted (cover) inside the circle instead of the initials; null = initials. */
    var picture: java.awt.image.BufferedImage? = null
        set(value) { field = value; repaint() }

    override fun paintComponent(g: java.awt.Graphics) {
        val g2 = g.create() as java.awt.Graphics2D
        g2.setRenderingHint(java.awt.RenderingHints.KEY_ANTIALIASING, java.awt.RenderingHints.VALUE_ANTIALIAS_ON)
        val s = minOf(width, height)
        val x = (width - s) / 2
        val y = (height - s) / 2
        val img = picture
        if (img != null && img.width > 0 && img.height > 0) {
            g2.setRenderingHint(java.awt.RenderingHints.KEY_INTERPOLATION, java.awt.RenderingHints.VALUE_INTERPOLATION_BILINEAR)
            g2.clip(java.awt.geom.Ellipse2D.Float(x.toFloat(), y.toFloat(), s.toFloat(), s.toFloat()))
            val k = maxOf(s.toDouble() / img.width, s.toDouble() / img.height)
            val w = (img.width * k).toInt()
            val h = (img.height * k).toInt()
            g2.drawImage(img, x + (s - w) / 2, y + (s - h) / 2, w, h, null)
            g2.dispose()
            return
        }
        g2.color = fill
        g2.fillOval(x, y, s, s)
        g2.dispose()
        super.paintComponent(g)
    }
}

private fun avatarColor(seed: String): Color {
    val palette = listOf(0x1E88E5, 0x43A047, 0x8E24AA, 0xF4511E, 0x00897B, 0x6D4C41, 0x3949AB, 0xC0CA33)
    return Color(palette[Math.floorMod(seed.hashCode(), palette.size)])
}

/** Icon: the platform icon for known names, else the name in muted text. */
fun renderIcon(metadata: JsonNode): JComponent {
    val name = metadata.text("icon")
    // the token was stripped of its `vaadin:` prefix BEFORE the lookup, so no icon ever matched and
    // the name ("calendar") was printed; an icon without a glyph shows a symbol, never its name
    val icon = wireIcon(name)
    val label = when {
        icon != null -> JBLabel(icon)
        else -> JBLabel(plain(wireIconText(name) ?: "•"))
    }
    metadata.text("color").takeIf { it.isNotBlank() }?.let { c -> runCatching { java.awt.Color.decode(c) }.getOrNull()?.let { label.foreground = it } }
    return label.accessibleName(WireIcons.bareName(name).replace('-', ' '))
}

/** Details: a disclosure — the summary toggles the content. */
fun renderDetails(r: ComponentRenderer, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val content = r.render(metadata.path("content"), state, data)
    val summary = r.render(metadata.path("summary"), state, data)
    val toggle = JButton().apply {
        isBorderPainted = false
        isContentAreaFilled = false
        border = JBUI.Borders.empty()
    }
    fun sync() {
        toggle.text = if (content.isVisible) "▾" else "▸"
        toggle.accessibleName(if (content.isVisible) "Collapse" else "Expand")
    }
    content.isVisible = metadata.bool("opened")
    toggle.addActionListener {
        content.isVisible = !content.isVisible
        sync()
        content.parent?.revalidate()
    }
    sync()
    val header = JPanel(FlowLayout(FlowLayout.LEFT, JBUI.scale(4), 0)).apply { isOpaque = false; add(toggle); add(summary) }
    return verticalPanel(4).apply {
        addStacked(header, 0)
        addStacked(content.apply { border = JBUI.Borders.emptyLeft(20) }, 4)
    }
}

/** Tooltip: the wrapped component with the tooltip text. */
fun renderTooltip(r: ComponentRenderer, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent =
    r.render(metadata.path("wrapped"), state, data).apply {
        toolTipText = plainTip(metadata.text("text"))
        accessibleDescription(metadata.text("text"))
    }

/** Notification met inline: a tinted strip with the title and text. */
fun renderNotification(metadata: JsonNode): JComponent = JPanel(FlowLayout(FlowLayout.LEFT, JBUI.scale(8), JBUI.scale(6))).apply {
    background = JBUI.CurrentTheme.NotificationInfo.backgroundColor()
    border = BorderFactory.createLineBorder(JBUI.CurrentTheme.NotificationInfo.borderColor())
    metadata.text("title").takeIf { it.isNotBlank() }?.let { add(JBLabel(plain(it)).apply { font = font.deriveFont(Font.BOLD) }) }
    metadata.text("text").takeIf { it.isNotBlank() }?.let { add(JBLabel(plain(it))) }
    accessibleName(listOf(metadata.text("title"), metadata.text("text")).filter { it.isNotBlank() }.joinToString(": "))
}

/** NotFound: title, message and a way back. */
fun renderNotFound(ctx: AppContext, metadata: JsonNode): JComponent {
    val panel = verticalPanel()
    panel.addStacked(JBLabel(plain(metadata.text("title", "Not found"))).apply { font = font.deriveFont(Font.BOLD, font.size2D * 1.4f) }, 0)
    panel.addStacked(muted(metadata.text("message", "The page you are looking for does not exist."), smaller = false), JBGap)
    val back = metadata.text("backRoute")
    if (back.isNotBlank()) panel.addStacked(ActionLink(plain(metadata.text("backLabel", "Go back"))) { ctx.navigate(back, "", null, "") }, JBGap)
    return panel
}

/** Cookies do not exist in the IDE; the consent strip still shows its message and is dismissible. */
private val dismissedConsents = java.util.Collections.synchronizedSet(HashSet<String>())

fun renderCookieConsent(metadata: JsonNode): JComponent {
    val key = metadata.text("cookieName", "cookieconsent_status")
    if (key in dismissedConsents) return JPanel().apply { isOpaque = false; isVisible = false }
    val strip = JPanel(BorderLayout(JBUI.scale(8), 0)).apply {
        border = JBUI.Borders.empty(6, 10)
        background = JBUI.CurrentTheme.NotificationInfo.backgroundColor()
    }
    val text = JPanel(FlowLayout(FlowLayout.LEFT, JBUI.scale(6), 0)).apply { isOpaque = false }
    text.add(JBLabel(plain(metadata.text("message", "This app uses cookies."))))
    metadata.text("learnMoreLink").takeIf { it.isNotBlank() }?.let { link ->
        text.add(ActionLink(plain(metadata.text("learnMore", "Learn more"))) { SafeHtml.browse(link) })
    }
    strip.add(text, BorderLayout.CENTER)
    strip.add(JButton(plain(metadata.text("dismiss", "Got it"))).apply {
        addActionListener {
            dismissedConsents += key
            strip.isVisible = false
            strip.parent?.revalidate()
        }
    }, BorderLayout.EAST)
    return strip.accessibleName("Cookie consent")
}

/** Element: an arbitrary HTML element — rendered as HTML text; a `click` handler runs its action. */
fun renderElement(ctx: AppContext, metadata: JsonNode): JComponent {
    val name = metadata.text("name", "div")
    val attributes = metadata.path("attributes")
    // an <iframe> (the Explorer's app previews): the page it frames, embedded as an app of its own
    if (name.equals("iframe", ignoreCase = true)) return renderAppPreview(ctx, attributes.text("src"), attributes.text("title"))
    val content = metadata.text("content")
    val html = if (metadata.bool("html")) SafeHtml.sanitize(content) else com.intellij.openapi.util.text.StringUtil.escapeXmlEntities(content)
    val on = metadata.path("on")
    fun handler(event: String) = on.path(event).takeIf { it.isTextual && it.asText().isNotBlank() }?.asText()
    val style = ElementStyles.parse(attributes.text("style"))
    // a raw <button> is a BUTTON (it was an inert label): click and double-click run their actions
    if (name.equals("button", ignoreCase = true)) {
        val button = JButton(plain(com.intellij.openapi.util.text.StringUtil.unescapeXmlEntities(
            com.intellij.openapi.util.text.StringUtil.removeHtmlTags(html))))
        handler("click")?.let { action -> button.addActionListener { ctx.runAction(action, null) } }
        handler("dblclick")?.let { action ->
            button.addMouseListener(object : MouseAdapter() {
                override fun mouseClicked(e: MouseEvent) { if (e.clickCount == 2) ctx.runAction(action, null) }
            })
        }
        return button
    }
    // links in the markup must be clickable — a JLabel paints them and ignores the click
    if (metadata.bool("html") && Regex("<a\\s[^>]*href", RegexOption.IGNORE_CASE).containsMatchIn(html)) {
        val pane = linkingHtmlPane(if (name in setOf("h1", "h2", "h3", "h4", "b", "strong", "em", "i", "small", "code", "pre")) "<$name>$html</$name>" else html)
        metadata.path("on").path("click").takeIf { it.isTextual && it.asText().isNotBlank() }?.let { action ->
            pane.addMouseListener(object : MouseAdapter() {
                override fun mouseClicked(e: MouseEvent) = ctx.runAction(action.asText(), null)
            })
        }
        return pane
    }
    // trusted markup the plugin builds: the content inside it is sanitised or escaped above
    val label = JBLabel(if (name in setOf("h1", "h2", "h3", "h4", "b", "strong", "em", "i", "small", "code", "pre")) {
        "<html><$name>$html</$name></html>"
    } else {
        "<html>$html</html>"
    })
    ElementStyles.apply(label, style)
    handler("click")?.let { action ->
        label.cursor = java.awt.Cursor.getPredefinedCursor(java.awt.Cursor.HAND_CURSOR)
        label.addMouseListener(object : MouseAdapter() {
            override fun mouseClicked(e: MouseEvent) = ctx.runAction(action, null)
        })
    }
    return label
}

/**
 * An `<iframe>` of a Mateu page (the Explorer's "App preview"): Swing has no browser frame, so the
 * framed page's app is found (its manifest, from the full path upwards — [MountLinks]) and embedded
 * as an island of its own, under a line naming it and an "Open ↗" that opens it in its own tab. A
 * page that is not a Mateu app (or does not answer) leaves the line and the link. It used to draw
 * an empty `<html></html>` label, so these examples could not be seen on desktop at all.
 */
internal fun renderAppPreview(ctx: AppContext, src: String, title: String): JComponent {
    val panel = verticalPanel(0)
    if (src.isBlank()) return panel
    val head = JPanel(FlushFlowLayout(JBUI.scale(8))).apply { isOpaque = false }
    head.add(muted(title.ifBlank { "App preview: $src" }, smaller = true))
    head.add(ActionLink(plain("Open ↗")) { MountLinks.open(ctx, src, title.ifBlank { src }) })
    panel.addStacked(head, 6)
    val slot = JPanel(BorderLayout()).apply { isOpaque = false }
    slot.add(muted("Loading preview…"), BorderLayout.CENTER)
    panel.addStacked(slot, 0)
    panel.border = JBUI.Borders.compound(IdeBorderFactory.createRoundedBorder(), JBUI.Borders.empty(8))
    MountLinks.resolveInBackground(ctx.session.baseUrl, src) { target ->
        slot.removeAll()
        when (target) {
            is MountLinks.Target.App -> {
                if (!ctx.agentAuthored) declareRemotes(ctx.session, listOf(target.baseUrl))
                val island = newIsland(ctx, remoteSession(ctx.session, target.baseUrl))
                slot.add(island.contentPane!!, BorderLayout.CENTER)
                // a fresh load of that app, as the frame's page load is
                island.navigate(target.route.ifBlank { "" }, null, null, "")
            }
            is MountLinks.Target.Navigate -> {
                val island = newIsland(ctx, ctx.session)
                slot.add(island.contentPane!!, BorderLayout.CENTER)
                island.navigate(target.route, null, null, "")
            }
            else -> slot.add(muted("This page is not a Mateu app the desktop can embed — open it on its own."), BorderLayout.CENTER)
        }
        slot.revalidate()
        slot.repaint()
    }
    return panel.accessibleName(title.ifBlank { "App preview" })
}

// ── editors shown read-only ─────────────────────────────────────────────────────────────────

/** BPMN: the process as an ordered list of its named flow nodes (start → tasks → end). */
fun renderBpmn(metadata: JsonNode): JComponent {
    val nodes = bpmnFlowNodes(metadata.text("xml"))
    val model = BpmnDiagrams.parse(metadata.text("xml"))
    val panel = verticalPanel(4)
    panel.addStacked(JBLabel("Process").apply { font = font.deriveFont(Font.BOLD) }, 0)
    if (model == null || model.nodes.isEmpty()) {
        panel.addStacked(muted("Empty or unreadable BPMN diagram."), 4)
    } else if (model.laidOut) {
        // drawn as laid out in the XML (the web's bpmn-js view); wide processes scroll sideways
        val canvas = BpmnCanvas(model)
        panel.addStacked(ContentHeightScrollPane(canvas).apply {
            border = null
            verticalScrollBarPolicy = javax.swing.ScrollPaneConstants.VERTICAL_SCROLLBAR_NEVER
        }, 4)
    } else {
        // no layout: an outline whose gateways list their branches
        for ((depth, text) in BpmnDiagrams.outline(model)) {
            panel.addStacked(JBLabel(plain(text)).apply { border = JBUI.Borders.emptyLeft(depth * 18) }, 2)
        }
    }
    return panel.accessibleName("BPMN process: " + nodes.joinToString(", ") { it.second })
}

/** (element kind, label) of the flow nodes in a BPMN XML, in sequence-flow order when it can tell. */
internal fun bpmnFlowNodes(xml: String): List<Pair<String, String>> {
    if (xml.isBlank()) return emptyList()
    val doc = runCatching {
        val f = javax.xml.parsers.DocumentBuilderFactory.newInstance()
        f.isNamespaceAware = true
        f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
        f.newDocumentBuilder().parse(org.xml.sax.InputSource(java.io.StringReader(xml)))
    }.getOrNull() ?: return emptyList()
    val kinds = setOf("startEvent", "endEvent", "task", "userTask", "serviceTask", "scriptTask", "manualTask",
        "businessRuleTask", "sendTask", "receiveTask", "subProcess", "callActivity", "exclusiveGateway",
        "parallelGateway", "inclusiveGateway", "eventBasedGateway", "intermediateCatchEvent", "intermediateThrowEvent")
    val all = doc.getElementsByTagNameNS("*", "*")
    val byId = LinkedHashMap<String, Pair<String, String>>()
    val flows = ArrayList<Pair<String, String>>()
    for (i in 0 until all.length) {
        val e = all.item(i) as org.w3c.dom.Element
        val local = e.localName ?: e.tagName.substringAfter(':')
        if (local in kinds) byId[e.getAttribute("id")] = local to e.getAttribute("name").ifBlank { local }
        if (local == "sequenceFlow") flows += e.getAttribute("sourceRef") to e.getAttribute("targetRef")
    }
    val start = byId.entries.firstOrNull { it.value.first == "startEvent" }?.key ?: return byId.values.toList()
    val ordered = LinkedHashMap<String, Pair<String, String>>()
    val queue = ArrayDeque(listOf(start))
    while (queue.isNotEmpty()) {
        val id = queue.removeFirst()
        if (id in ordered) continue
        byId[id]?.let { ordered[id] = it }
        flows.filter { it.first == id }.forEach { queue.addLast(it.second) }
    }
    byId.forEach { (id, v) -> if (id !in ordered) ordered[id] = v }
    return ordered.values.toList()
}

// ── conversation ───────────────────────────────────────────────────────────────────────────

/** MessageList: author (avatar initials), time and text per message. */
fun renderMessageList(metadata: JsonNode): JComponent {
    val panel = verticalPanel(6)
    for (m in metadata.path("items").items()) {
        val user = m.text("userName")
        val row = JPanel(BorderLayout(JBUI.scale(8), 0)).apply { isOpaque = false }
        row.add(renderAvatar(m.deepCopy<com.fasterxml.jackson.databind.node.ObjectNode>().apply {
            put("name", user)
            put("abbreviation", m.text("userAbbr"))
        }), BorderLayout.WEST)
        val body = verticalPanel(2)
        body.addStacked(JBLabel("<html><b>${com.intellij.openapi.util.text.StringUtil.escapeXmlEntities(user)}</b> " +
            "<span style='color:gray'>${com.intellij.openapi.util.text.StringUtil.escapeXmlEntities(m.text("time"))}</span></html>"), 0)
        body.addStacked(JBLabel("<html>${com.intellij.openapi.util.text.StringUtil.escapeXmlEntities(m.text("text"))}</html>"), 0)
        row.add(body, BorderLayout.CENTER)
        panel.addStacked(row.accessibleName("$user: ${m.text("text")}"), 6)
    }
    return panel.accessibleName("Messages")
}

/** MessageInput: a text field + Send; Enter or Send runs `actionId` with `{message}`. */
fun renderMessageInput(ctx: AppContext, metadata: JsonNode): JComponent {
    val field = JBTextField().accessibleName("Message")
    val send = JButton("Send")
    fun submit() {
        val text = field.text.trim()
        val actionId = metadata.text("actionId")
        if (text.isBlank() || actionId.isBlank()) return
        ctx.runAction(actionId, mapOf("message" to text))
        field.text = ""
    }
    field.addActionListener { submit() }
    send.addActionListener { submit() }
    return JPanel(BorderLayout(JBUI.scale(6), 0)).apply {
        isOpaque = false
        add(field, BorderLayout.CENTER)
        add(send, BorderLayout.EAST)
    }
}

/** Chat: the assistant conversation inline (same mateu-chat SSE contract as the app's assistant). */
fun renderChat(ctx: AppContext, metadata: JsonNode): JComponent {
    val url = metadata.text("sseUrl")
    if (url.isBlank()) return muted("Chat: no endpoint configured.")
    lateinit var panel: JComponent
    // the agent's close-requested folds the inline panel away
    panel = buildChatPanel(ctx.session, url, metadata.text("uploadUrl").ifBlank { null }, host = ctx) { panel.isVisible = false }
        .fixedHeight(JBUI.scale(360))
    return panel
}

// ── overlays met inline, and islands ────────────────────────────────────────────────────────

/** Dialog / Drawer inside a tree (not an Add fragment): opened as the usual overlay, once. */
fun renderInlineOverlay(ctx: AppContext, component: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    SwingUtilities.invokeLater { ctx.openOverlayOnce(component, state, data) }
    return JPanel().apply { isOpaque = false; isVisible = false }
}

/** ConfirmDialog: when `openedCondition` holds, a modal with confirm / reject / cancel → their actions. */
fun renderConfirmDialog(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val condition = metadata.text("openedCondition")
    val opened = condition.isNotBlank() && runCatching {
        val m = r.ctx.session.mapper
        @Suppress("UNCHECKED_CAST")
        Expressions.truthy(Expressions.evaluate(condition, mapOf(
            "state" to m.convertValue(state, Map::class.java) as Map<String, Any?>?,
            "data" to m.convertValue(data, Map::class.java) as Map<String, Any?>?,
            "appState" to r.ctx.session.appState,
        )))
    }.getOrDefault(false)
    if (!opened) return JPanel().apply { isOpaque = false; isVisible = false }
    val body = renderAll(r, kids(component), state, data)
    // headless (a render probe or test): no option pane can open; the body is still rendered, in place
    if (java.awt.GraphicsEnvironment.isHeadless()) return body
    SwingUtilities.invokeLater {
        val options = buildList {
            add(metadata.text("confirmText", "OK") to metadata.text("confirmActionId"))
            if (metadata.bool("canReject")) add(metadata.text("rejectText", "No") to metadata.text("rejectActionId"))
            if (metadata.bool("canCancel")) {
                val decline = metadata.text("rejectText").takeIf { it.isNotBlank() && !metadata.bool("canReject") }
                    ?: io.mateu.ijp.state.ActionConfirmation.declineText(listOf(metadata.text("header"), metadata.text("confirmText")), MoneyValues.uiLocale())
                add(decline to metadata.text("cancelActionId"))
            }
        }
        val choice = javax.swing.JOptionPane.showOptionDialog(
            r.ctx.contentPane, body, metadata.text("header", "Confirm"),
            javax.swing.JOptionPane.DEFAULT_OPTION, javax.swing.JOptionPane.QUESTION_MESSAGE, null,
            options.map { it.first }.toTypedArray(), options.first().first,
        )
        options.getOrNull(choice)?.second?.takeIf { it.isNotBlank() }?.let { r.ctx.runAction(it, null) }
    }
    return JPanel().apply { isOpaque = false; isVisible = false }
}

/**
 * The session a MicroFrontend island runs in: the host's for the same backend; for another origin
 * its own that keeps the host app's REST source catalogue (what the island registers stays in the
 * app it is part of) and its credential scope. It carries this project's token only when the app's
 * own backend named it (a DECLARED remote, see CredentialScope); an island a remote named is
 * called anonymously.
 */
internal fun microFrontendSession(host: AppSession, metadata: JsonNode, declares: Boolean = true): AppSession {
    @Suppress("UNCHECKED_CAST")
    val appState = host.mapper.convertValue(metadata.path("appState"), Map::class.java) as Map<String, Any?>? ?: emptyMap()
    // the island's base url came in an ANSWER of the host's backend: that backend names it (unless
    // the screen is one an AGENT wrote — a `__preview__` of its YAML — whose islands name nothing)
    if (declares) declareRemotes(host, listOf(metadata.text("baseUrl")))
    return remoteSession(host, metadata.text("baseUrl"), appState)
}

/**
 * [host]'s backend names these remotes (a menu's federated entries, its home screen mounted from
 * another backend, an island or app preview of a page it answered): their origins may carry the
 * user's credentials — only when [host] is a ROOT session ([io.mateu.ijp.api.CredentialScope.declare]).
 * The ONE place trust is granted; opening a session ([remoteSession]) never grants it (B1).
 */
internal fun declareRemotes(host: AppSession, baseUrls: List<String?>) {
    val resolved = baseUrls.filterNotNull().filter { it.isNotBlank() }
        .map { io.mateu.ijp.api.Urls.resolve(host.baseUrl, it).trimEnd('/') }
    if (resolved.isNotEmpty()) host.credentials.declare(host.baseUrl, resolved)
}

/** The base urls of an app menu's entries (its federated leaves, at any depth). */
internal fun menuRemotes(menu: JsonNode?): List<String> {
    val out = mutableListOf<String>()
    fun walk(items: JsonNode?) {
        if (items == null || !items.isArray) return
        for (item in items) {
            item.path("baseUrl").takeIf { it.isTextual && it.asText().isNotBlank() }?.let { out += it.asText() }
            walk(item.path("submenus"))
        }
    }
    walk(menu)
    return out
}

/**
 * The session content of ANOTHER backend runs in (an island, a remote menu option, a remote screen
 * mounted as the shell's home): the host's for the same backend, else its own with the host app's
 * source catalogue and credential scope.
 */
internal fun remoteSession(host: AppSession, baseUrl: String?, appState: Map<String, Any?> = emptyMap()): AppSession {
    // a PATH base url (`/fed`, `/apps/x`) is a mount of the host's own origin, as the browser reads
    // it — taken as it came, every request of the island went to "/fed/mateu/v3/sync/…" with no host
    val base = io.mateu.ijp.api.Urls.resolve(host.baseUrl, baseUrl.orEmpty()).trimEnd('/')
    if (base.isBlank() || base == host.baseUrl.trimEnd('/')) return host
    // it DECLARES nothing (B1): the url may be whatever an agent's navigation wrote — the
    // credentials go only where the app's backend already named ([declareRemotes])
    val tokens = if (host.credentials.mayCarryCredentials(base)) host.apiClient.tokenProvider
        else io.mateu.ijp.api.TokenProvider.NONE
    val mounted = AppSession(base, appState, tokens, sources = host.sources, credentials = host.credentials)
    mounted.notifier = host.notifier // its messages show where the host's do, not in a dialog
    // it works in the name of whoever uses the host: it ends with it, wherever it is shown
    val end = { mounted.dispose() }
    host.onDispose += end
    mounted.onDispose += { host.onDispose -= end }
    if (host.isDisposed) mounted.dispose()
    return mounted
}

/**
 * A context for content embedded in [host]'s page (a micro frontend, an app preview): its own
 * slot, no window title, no error dialogs — but a failure SAYS so in the slot (an island whose
 * backend is down used to stay an empty box, the reason only in the log).
 */
internal fun newIsland(host: AppContext, session: AppSession): AppContext {
    val island = AppContext(session)
    island.ownsSession = island.session !== host.session
    island.agentAuthored = host.agentAuthored
    island.titleConsumer = {}
    island.silentErrors = true
    island.embedsApps = true
    val slot = island.newSlot()
    island.contentPane = slot
    island.onIslandFailure = { reason -> showIslandFailure(slot, session.baseUrl, reason) }
    host.adoptIsland(island, slot)
    return island
}

/** The muted notice a failing island leaves in its slot. */
internal fun showIslandFailure(slot: JComponent, baseUrl: String, reason: String) {
    slot.removeAll()
    slot.layout = BorderLayout()
    slot.add(muted(islandFailureText(baseUrl, reason)).accessibleName("Embedded app unavailable"), BorderLayout.CENTER)
    slot.revalidate()
    slot.repaint()
}

/** What a failing island says: which app, and why, in a line. */
internal fun islandFailureText(baseUrl: String, reason: String): String {
    val why = reason.trim().ifBlank { "no answer" }.let { if (it.length > 160) it.take(157) + "…" else it }
    return "⚠ The embedded app at $baseUrl could not be loaded ($why)."
}

/**
 * MicroFrontend: another Mateu UI embedded as an island with its own context. Same backend → the
 * same session (and credentials); another origin → its own session, with this project's token only
 * when the app's backend named it.
 */
fun renderMicroFrontend(ctx: AppContext, metadata: JsonNode): JComponent {
    val island = newIsland(ctx, microFrontendSession(ctx.session, metadata, declares = !ctx.agentAuthored))
    // chrome NONE / COMPACT / PAGE: a block of the host page, not a page (embeddedChrome.ts)
    island.embeddedChrome = io.mateu.ijp.state.EmbeddedChrome.of(metadata.text("chrome"))
    val slot = island.contentPane!!
    val resolved = metadata.path("resolved")
    if (resolved.isObject) {
        // the host resolved it (resolve = SERVER): painted without asking the remote
        island.enter(
            metadata.text("route").ifBlank { "/" },
            metadata.text("consumedRoute"),
            metadata.text("serverSideType").ifBlank { null },
            resolved,
        )
    } else {
        island.navigate(
            metadata.text("route").ifBlank { "/" },
            metadata.text("consumedRoute"),
            metadata.text("serverSideType").ifBlank { null },
            metadata.text("actionId"),
        )
    }
    return slot.accessibleName("Embedded app")
}

/** A scrollable block keeps its height inside a vertical stack (BoxLayout would squeeze it to its
 *  tiny minimum when the page is taller than the viewport). */
private fun <T : JComponent> T.fixedHeight(height: Int): T = apply {
    preferredSize = Dimension(preferredSize.width, height)
    minimumSize = Dimension(minimumSize.width, height)
}

private fun remPx(size: String, def: Int): Int {
    val s = size.trim()
    return when {
        s.endsWith("rem") -> ((s.removeSuffix("rem").toDoubleOrNull() ?: return JBUI.scale(def)) * 16).toInt().let(JBUI::scale)
        s.endsWith("px") -> JBUI.scale(s.removeSuffix("px").toDoubleOrNull()?.toInt() ?: def)
        else -> JBUI.scale(def)
    }
}
