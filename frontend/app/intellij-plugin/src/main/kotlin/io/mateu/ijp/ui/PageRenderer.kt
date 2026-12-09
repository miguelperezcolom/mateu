package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.ui.components.JBLabel
import com.intellij.util.ui.JBUI
import io.mateu.ijp.api.arr
import io.mateu.ijp.api.text
import java.awt.BorderLayout
import java.awt.Color
import java.awt.Component
import java.awt.Font
import java.awt.FlowLayout
import javax.swing.JComponent
import javax.swing.JPanel

/**
 * Page — port of the JavaFX `PageRenderer`. Header (title/subtitle + toolbar buttons), optional
 * banners, the body `children`, and a bottom button bar.
 */
fun renderPage(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val root = JPanel(BorderLayout(0, JBUI.scale(JBGap)))
    // `pageWidth`: fixed keeps a reading measure, fullWidth / edgeToEdge lift it (gutters 24 / 0)
    val widthPlan = PageLevel.widthPlan(PageLevel.pageWidthOf(metadata), parseMaxWidth(component.text("style")), JBUI.scale(1392))
    root.border = JBUI.Borders.empty(widthPlan.gutter)

    // Header (NORTH): title / subtitle / toolbar / banners — shared with the Form (PageChrome).
    val exprCtx = mapOf<String, Any?>("state" to r.ctx.currentComponentState, "appState" to r.ctx.appState, "route" to r.ctx.routeScope)
    // Body (CENTER): a single child fills; several stack vertically.
    val children = if (component.path("children").isArray) component.path("children").toList() else emptyList()
    // a listing below that asks for a bulk bar draws its selection actions THERE: the page's toolbar
    // (which repeats a listing page's actions) leaves them out
    val headerMetadata = BulkBars.withoutToolbarActions(metadata, BulkBars.bulkActionIdsBelow(children))
    PageChrome.header(r, headerMetadata, exprCtx, state, data)?.let { root.add(it, BorderLayout.NORTH) }
    val body: JComponent = if (children.size == 1) {
        r.render(children[0], state, data)
    } else {
        val stack = verticalPanel()
        for (child in children) stack.addStacked(r.render(child, state, data), JBGap)
        stack
    }
    // @Toc: an index of the page's sections beside it, with Ctrl+Alt+1..9 jumps (auto past 4 sections)
    val sections = PageLevel.sections(body)
    if (PageLevel.showsToc(metadata.path("toc"), sections.size)) {
        val withIndex = JPanel(BorderLayout(JBUI.scale(16), 0)).apply { isOpaque = false }
        withIndex.add(body, BorderLayout.CENTER)
        withIndex.add(PageLevel.tocPanel(root, sections), BorderLayout.EAST)
        root.add(withIndex, BorderLayout.CENTER)
    } else {
        root.add(body, BorderLayout.CENTER)
    }

    // Bottom button bar (SOUTH).
    // ...preceded by the page's footer components (HeaderSupplier's footer)
    val footer = PageChrome.footer(r, metadata, state, data)
    val buttons = metadata.arr("buttons")
    if (buttons.isNotEmpty() || footer != null) {
        val south = verticalPanel(0)
        footer?.let { south.addStacked(it, if (buttons.isNotEmpty()) JBGap else 0) }
        if (buttons.isNotEmpty()) {
            val row = buttonRow(r, buttons)
            row.border = JBUI.Borders.emptyTop(JBGap)
            south.addStacked(row, 0)
        }
        root.add(south, BorderLayout.SOUTH)
    }
    // The page's own CSS style caps the content width (e.g. `max-width:900px;margin:auto`, how the
    // web keeps forms readable) — anchored left, the IDE way, instead of centered.
    // @Compact: the denser spacing / captions / rows of `--mateu-compact`
    if (PageLevel.isCompact(component.text("style"))) PageLevel.compact(root)
    widthPlan.maxWidth?.let { return MaxWidthPanel(it, root) }
    return root
}

/**
 * A row of action buttons — a page toolbar, a listing's toolbar (with its [listingId], whose
 * selection the buttons' expressions see), a form's buttons, a dialog's footer: what does not fit
 * goes into "More ▾" (§B4, [ActionBar]).
 */
internal fun buttonRow(r: ComponentRenderer, buttons: List<JsonNode>, listingId: String? = null): JComponent =
    ActionBar.of(r.ctx, buttons, listingId)

internal fun renderBanner(banner: JsonNode): JComponent {
    // IJ-08: the theme's own Banner colours (light pastels used to glare out of a dark IDE).
    val tone = ToneColors.toneOf(banner.text("theme", "INFO")).let { if (it == ToneColors.Tone.NEUTRAL) ToneColors.Tone.INFO else it }
    val bg = ToneColors.background(tone)
    val fg = ToneColors.foreground()
    val panel = JPanel()
    panel.layout = javax.swing.BoxLayout(panel, javax.swing.BoxLayout.Y_AXIS)
    panel.background = bg
    panel.isOpaque = true
    panel.border = JBUI.Borders.compound(
        JBUI.Borders.customLine(ToneColors.border(tone), 1),
        JBUI.Borders.empty(10, 12),
    )
    val bTitle = banner.text("title")
    if (bTitle.isNotBlank()) {
        val l = JBLabel(plain(bTitle))
        l.foreground = fg
        l.font = l.font.deriveFont(Font.BOLD)
        l.alignmentX = Component.LEFT_ALIGNMENT
        panel.add(l)
    }
    val desc = banner.text("description")
    if (desc.isNotBlank()) {
        val l = JBLabel(plain(desc))
        l.foreground = fg
        l.alignmentX = Component.LEFT_ALIGNMENT
        panel.add(l)
    }
    val closeable = banner.path("hasCloseButton").asBoolean(false)
    val timeout = banner.path("timeoutSeconds").asInt(0)
    if (!closeable && timeout <= 0) return panel
    // `hasCloseButton` → a ✕ that dismisses it; `timeoutSeconds` → it goes on its own (both ignored before)
    val host = JPanel(BorderLayout(JBUI.scale(8), 0))
    host.background = bg
    host.isOpaque = true
    host.border = panel.border
    panel.border = null
    host.add(panel, BorderLayout.CENTER)
    fun dismiss() {
        val parent = host.parent ?: return
        host.isVisible = false
        parent.revalidate()
        parent.repaint()
    }
    if (closeable) {
        val close = javax.swing.JButton("✕").apply {
            putClientProperty("JButton.buttonType", "square")
            isContentAreaFilled = false
            isBorderPainted = false
            toolTipText = "Dismiss"
            accessibleName("Dismiss ${bTitle.ifBlank { "banner" }}")
            addActionListener { dismiss() }
        }
        host.add(JPanel(BorderLayout()).apply { isOpaque = false; add(close, BorderLayout.NORTH) }, BorderLayout.EAST)
    }
    if (timeout > 0) javax.swing.Timer(timeout * 1000) { dismiss() }.apply { isRepeats = false; start() }
    return host
}


/**
 * A header badge. IJ-01: it set a light pastel background and NO foreground, so under Darcula the
 * theme's light-grey label text sat on a light chip at ~1.6:1. Background and text now both come
 * from the current theme ([ToneColors]), so the pair is readable in light and dark alike.
 */
internal fun headerBadge(badge: JsonNode, exprCtx: Map<String, Any?>): JComponent {
    val tone = when (badge.text("color").lowercase()) {
        "success" -> ToneColors.Tone.SUCCESS
        "error" -> ToneColors.Tone.DANGER
        "warning" -> ToneColors.Tone.WARNING
        else -> ToneColors.Tone.NEUTRAL
    }
    return JBLabel(plain(io.mateu.ijp.state.Expressions.interpolate(badge.text("text"), exprCtx))).apply {
        isOpaque = true
        background = ToneColors.background(tone)
        foreground = ToneColors.foreground()
        border = JBUI.Borders.empty(2, 8)
    }
}

/**
 * The page header's record/context switcher (`PageDto.switcher`): a muted hint + a combo box on the
 * current value. Picking another entry runs the switcher's action (`_switchRecord`) with
 * `{_record: value}`; `disabled` makes it read-only; `searchable` adds the IDE's speed search
 * (type over the open list to filter/jump), the platform idiom for a filterable combo.
 */
internal fun renderRecordSwitcher(r: ComponentRenderer, switcher: PageSlots.Switcher): JComponent {
    val row = JPanel(FlushFlowLayout(JBUI.scale(6)))
    row.isOpaque = false
    val hint = JBLabel(plain(switcher.label))
    hint.foreground = ToneColors.secondaryText()
    row.add(hint)

    val combo = com.intellij.openapi.ui.ComboBox(javax.swing.DefaultComboBoxModel(switcher.options.toTypedArray()))
    combo.renderer = object : com.intellij.ui.ColoredListCellRenderer<PageSlots.SwitcherOption>() {
        override fun customizeCellRenderer(
            list: javax.swing.JList<out PageSlots.SwitcherOption>,
            value: PageSlots.SwitcherOption?,
            index: Int,
            selected: Boolean,
            hasFocus: Boolean,
        ) {
            if (value == null) return
            append(value.label)
            // Descriptions only in the open list — the closed box shows just the current value.
            if (index >= 0 && value.description.isNotBlank()) {
                append("  " + value.description, com.intellij.ui.SimpleTextAttributes.GRAYED_ATTRIBUTES)
            }
        }
    }
    combo.selectedIndex = switcher.selectedIndex
    combo.isEnabled = !switcher.disabled
    hint.labelling(combo)
    combo.accessibleDescription(if (switcher.type == "context") "Changes the context of this page" else "Shows another record")
    if (switcher.searchable) runCatching { com.intellij.ui.ComboboxSpeedSearch.installOn(combo) }
    combo.addItemListener { e ->
        if (e.stateChange != java.awt.event.ItemEvent.SELECTED) return@addItemListener
        val picked = e.item as? PageSlots.SwitcherOption ?: return@addItemListener
        PageSlots.switchParameters(switcher, picked)?.let { r.ctx.runAction(switcher.actionId, it) }
    }
    row.add(combo)
    return row
}
