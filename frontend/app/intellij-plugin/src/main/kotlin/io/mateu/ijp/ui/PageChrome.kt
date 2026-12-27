package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBTabbedPane
import com.intellij.util.ui.JBUI
import io.mateu.ijp.api.arr
import io.mateu.ijp.api.bool
import io.mateu.ijp.api.text
import io.mateu.ijp.state.AppContext
import io.mateu.ijp.state.Expressions
import java.awt.FlowLayout
import java.awt.Font
import javax.swing.JComponent
import javax.swing.JPanel

/**
 * What every page shares on the desktop — the header (overline, title, subtitle, badges, KPIs,
 * toolbar, banners), the gutter around a page's content, the type scale and the `${…}` context.
 *
 * Before this, the header existed only in the Page renderer: a YAML `Form` (every Star Wars and
 * museum record page) showed its title as the raw template `${state.name}` and dropped its toolbar,
 * so a record could not be edited nor left from the page.
 */
object PageChrome {

    /** The page gutter, in unscaled px (the IntelliJ guidelines' dialog/content inset). */
    const val GUTTER = 16

    /** The platform label size the design sizes below are written against (13px on every OS). */
    private const val BASE_LABEL_PX = 13f

    /**
     * A font size written for a 13px label, scaled like the IDE's own label: it follows the IDE zoom
     * AND the user's font size. A bare `deriveFont(20f)` is unscaled — at 200% (HiDPI without the
     * system scale) or with a bigger UI font, every title came out smaller than the body text.
     */
    fun fontSize(px: Float, labelSize: Float = JBUI.Fonts.label().size2D): Float = px * labelSize / BASE_LABEL_PX

    fun sized(font: Font, px: Float, style: Int = font.style): Font = font.deriveFont(style, fontSize(px))

    /** The title of a page (h1 of the content area). */
    fun titleFont(base: Font): Font = sized(base, 20f, Font.BOLD)

    /**
     * Whether a server-side component is a whole PAGE whose root brings no gutter of its own: a
     * composed archetype (wizard, dashboard, welcome, item overview…) whose root is a plain layout.
     * The server stamps `pageType` on a page's envelope only (an island inside a page has none); a
     * Page, a Crud, an App (mediator) and a Form pad themselves.
     */
    fun padsAsPage(serverSide: JsonNode): Boolean {
        if (serverSide.text("pageType").isBlank()) return false
        val first = serverSide.path("children").path(0)
        if (first.isMissingNode || first.text("type") != "ClientSide") return false
        return first.path("metadata").text("type") !in setOf("Page", "App", "Crud", "Form")
    }

    /**
     * The `${…}` context a component's texts are interpolated against: the component's own state
     * when it carries one, else the screen's live state, plus its data and the app state.
     */
    fun exprContext(ctx: AppContext, state: JsonNode?, data: JsonNode? = null): Map<String, Any?> = mapOf(
        "state" to (if (state != null && state.isObject && state.size() > 0) state else ctx.currentComponentState),
        "data" to (data ?: ctx.mapper.createObjectNode()),
        "appState" to ctx.appState,
        "route" to ctx.routeScope,
    )

    /** [metadata] with the text [keys] interpolated (a copy; the wire node is left untouched). */
    fun interpolated(metadata: JsonNode, keys: Collection<String>, exprCtx: Map<String, Any?>): JsonNode {
        if (metadata !is ObjectNode || keys.none { metadata.path(it).isTextual && metadata.path(it).asText().contains("\${") }) {
            return metadata
        }
        val copy = metadata.deepCopy()
        for (k in keys) {
            val v = copy.path(k)
            if (v.isTextual && v.asText().contains("\${")) copy.put(k, Expressions.interpolate(v.asText(), exprCtx))
        }
        return copy
    }

    /**
     * The page's breadcrumb, above the title: its declared breadcrumbs (`PageDto.breadcrumbs`) when
     * it has them, else the server's trail ([TrailCrumbs]) with the menu path in front of its first
     * level. Only on a routed view's own top-level header (never an island's or an embedded micro
     * frontend's), and not when the page or the shell turns breadcrumbs off. It also notes the
     * page's title under its route, which names that level in later trails.
     */
    private fun breadcrumbRow(r: ComponentRenderer, metadata: JsonNode, title: String, texts: Boolean): JComponent? {
        val ctx = r.ctx
        if (!texts || ctx.silentErrors || ctx.embeddedChrome != null || metadata.path("level").asInt(0) != 0) return null
        if (title.isNotBlank()) ctx.session.seenTitles.note(ctx.currentRoute, title)
        val levels = LevelSwitcher.levelsOf(ctx.trail)
        // a record shown at the trail's last level: a recent record of that level (the switcher's)
        ctx.session.levelRecents.noteShown(levels, title)
        if (metadata.bool("noBreadcrumbs") || ctx.session.appMetadata?.bool("noBreadcrumbs") == true) return null
        val declared = metadata.path("breadcrumbs")
        // the trail level of each crumb (null: a declared crumb, or a menu group in front of level 0)
        var levelOfCrumb: (Int) -> Int? = { null }
        val crumbs = if (declared.isArray && declared.size() > 0) {
            declared.map { TrailCrumbs.Crumb(it.text("text"), it.text("link").ifBlank { null }) }
        } else {
            val ofTrail = TrailCrumbs.crumbsOf(ctx.trail, title) { ctx.session.seenTitles.titleOf(it) }
            val withMenu = TrailCrumbs.withMenuPrefix(ofTrail, ctx.session.appMenu)
            // the menu path REPLACES the first crumb: its last entry is level 0
            val offset = withMenu.size - ofTrail.size
            levelOfCrumb = { c -> (c - offset).takeIf { it >= 0 && it < levels.size } }
            withMenu
        }
        if (crumbs.isEmpty()) return null
        val switchable = if (crumbs.size > 1) LevelSwitcher.switchableLevels(levels).toSet() else emptySet()
        val row = JPanel(FlushFlowLayout(JBUI.scale(4)))
        row.isOpaque = false
        crumbs.forEachIndexed { i, crumb ->
            if (i > 0) row.add(JBLabel("›").apply { foreground = ToneColors.secondaryText() })
            val route = crumb.route
            row.add(
                if (route != null) {
                    com.intellij.ui.components.ActionLink(plain(crumb.text)) { ctx.openRoute(route) }
                        .accessibleName(crumb.text)
                } else {
                    JBLabel(plain(crumb.text)).apply { foreground = ToneColors.secondaryText() }
                        .accessibleName("${crumb.text} (current page)")
                },
            )
            // the level switcher (§7): a ▾ right after a switchable level's crumb, when it offers a choice
            levelOfCrumb(i)?.takeIf { it in switchable }?.let { level ->
                LevelSwitcherUi.buttonFor(ctx, levels, level, crumb.text)?.let { row.add(it) }
            }
        }
        return row.accessibleName("Breadcrumb")
    }

    /**
     * The page header: overline, title (+ record switcher), subtitle, timestamp, peer navigation,
     * header badges, KPIs, toolbar (published to the host's native toolbar when there is one), FABs
     * and banners. Null when the metadata declares none of them.
     */
    fun header(
        r: ComponentRenderer,
        metadata: JsonNode,
        exprCtx: Map<String, Any?>,
        state: JsonNode? = null,
        data: JsonNode? = null,
    ): JComponent? {
        val header = verticalPanel(4)
        // an embedded micro frontend's own header: NONE = none, COMPACT = its actions only
        val parts = io.mateu.ijp.state.EmbeddedChrome.header(r.ctx.embeddedChrome)
        fun shown(text: String) = if (parts.texts) text else ""
        val title = shown(Expressions.interpolate(metadata.text("title", metadata.text("pageTitle")), exprCtx))
        val switcher = if (parts.texts) PageSlots.switcherOf(metadata) else null
        breadcrumbRow(r, metadata, title, parts.texts)?.let { header.addStacked(it, 4) }
        val overline = shown(Expressions.interpolate(metadata.text("overline"), exprCtx))
        if (overline.isNotBlank()) {
            header.addStacked(JBLabel(plain(overline.uppercase())).apply {
                foreground = ToneColors.secondaryText()
                font = font.deriveFont(font.size2D * 0.85f)
            }, 2)
        }
        // While there is no title yet, the placeholder stands in its place, dimmed (PageDto.titlePlaceholder).
        val placeholder = shown(metadata.text("titlePlaceholder"))
        if (title.isBlank() && placeholder.isNotBlank()) {
            header.addStacked(JBLabel(plain(placeholder)).apply {
                font = titleFont(font)
                foreground = ToneColors.secondaryText()
            }, 4)
        }
        if (title.isNotBlank() || switcher != null) {
            val titleRow = JPanel(FlushFlowLayout(JBUI.scale(12)))
            titleRow.isOpaque = false
            if (title.isNotBlank()) {
                val l = JBLabel(plain(title))
                l.font = titleFont(l.font)
                // the page's heading: a screen reader's heading navigation lands on it
                l.accessibleContext.accessibleName = title
                titleRow.add(l)
            }
            if (switcher != null) titleRow.add(renderRecordSwitcher(r, switcher))
            header.addStacked(titleRow, 4)
        }
        val subtitle = shown(Expressions.interpolate(metadata.text("subtitle"), exprCtx))
        if (subtitle.isNotBlank()) {
            header.addStacked(JBLabel(plain(subtitle)).apply { foreground = ToneColors.secondaryText() }, 8)
        }
        // "Last updated …" under the subtitle (PageDto.timestamp) — a template like the title
        // (`Image ${state.imageCredit}` showed as written); the web's factText does the same.
        val timestamp = shown(Expressions.interpolate(metadata.text("timestamp"), exprCtx))
        if (timestamp.isNotBlank()) {
            header.addStacked(JBLabel(plain(timestamp)).apply { foreground = ToneColors.secondaryText() }, 6)
        }
        // Record presence (@App(presence)): only on a routed view's own header, never an island's
        if (parts.texts && r.ctx.session.presence.enabled && !r.ctx.silentErrors && r.ctx.embeddedChrome == null &&
            metadata.path("level").asInt(0) == 0
        ) {
            val row = JPanel(FlowLayout(FlowLayout.LEFT, 0, 0)).apply { isOpaque = false }
            row.add(PresenceLabel(r.ctx))
            header.addStacked(row, 6)
        }
        // Previous / next record (PageDto.peerNav): a side without a route is disabled. Label and route
        // are templates (`${'$'}{state.nextId ? 'artworks/' + state.nextId : ''}` on a YAML page) —
        // navigating to the raw template failed, and a route that evaluates empty means "no next".
        val peerNav = metadata.path("peerNav")
        if (parts.texts && peerNav.isObject) {
            val row = JPanel(FlushFlowLayout(JBUI.scale(8)))
            row.isOpaque = false
            for ((labelKey, routeKey, previous) in listOf(Triple("prevLabel", "prevRoute", true), Triple("nextLabel", "nextRoute", false))) {
                val label = Expressions.interpolate(peerNav.text(labelKey), exprCtx)
                val declared = peerNav.text(routeKey)
                val route = Expressions.interpolate(declared, exprCtx).trim()
                if (label.isBlank() && declared.isBlank()) continue
                val button = javax.swing.JButton(plain(if (previous) "‹ $label" else "$label ›"))
                button.isEnabled = route.isNotBlank()
                button.accessibleContext.accessibleName = (if (previous) "Previous: " else "Next: ") + label
                button.addActionListener { r.ctx.openRoute(route) }
                row.add(button)
            }
            if (row.componentCount > 0) header.addStacked(row, 8)
        } else if (parts.texts && AutoPeerNav.applies(
                declaresPeerNav = false, level = metadata.path("level").asInt(0), enclosingPages = r.enclosingPages,
                island = r.ctx.silentErrors, embedded = r.ctx.embeddedChrome != null,
            )
        ) {
            // none declared: the automatic previous / next of a record reached from a collection
            AutoPeerNav.row(r.ctx)?.let { header.addStacked(it, 8) }
        }
        // @BadgeInHeader chips + KPI band under the title.
        val badges = if (parts.texts) metadata.arr("badges") else emptyList()
        if (badges.isNotEmpty()) {
            val row = JPanel(FlushFlowLayout(JBUI.scale(6)))
            row.isOpaque = false
            for (b in badges) row.add(headerBadge(b, exprCtx))
            header.addStacked(row, 6)
        }
        val kpis = if (parts.texts) metadata.arr("kpis") else emptyList()
        if (kpis.isNotEmpty()) {
            val row = JPanel(FlushFlowLayout(JBUI.scale(18)))
            row.isOpaque = false
            for (k in kpis) {
                val cell = verticalPanel(0)
                // a bare number reads as a figure ("7.900.000"), like the listing's own numbers
                val text = Expressions.interpolate(k.text("text"), exprCtx)
                val shown = KeyFigures.text(text, k.text("dataType"), Expressions.interpolate(k.text("locale"), exprCtx))
                val value = JBLabel(plain(shown ?: MoneyValues.figureText(text) ?: text))
                value.font = sized(value.font, 18f, Font.BOLD)
                headerTone(k.text("tone"))?.let { value.foreground = ToneColors.text(it) }
                cell.addStacked(value, 0)
                cell.addStacked(JBLabel(plain(Expressions.interpolate(k.text("title"), exprCtx))).apply {
                    foreground = ToneColors.secondaryText()
                }, 0)
                row.add(cell)
            }
            header.addStacked(row, 8)
        }
        // Toolbar actions go to the native host toolbar (editor header / tool window title) when the
        // host provides one — the IntelliJ-idiomatic spot; otherwise the inline button row.
        val (sections, toolbar) = (if (parts.actions) metadata.arr("toolbar").toList() else emptyList()).partition(::isSection)
        if (toolbar.isNotEmpty() && !r.ctx.publishToolbar(toolbar)) header.addStacked(buttonRow(r, toolbar), 8)
        // @Fab actions surface as header buttons — the desktop has no floating layer over the editor.
        val fabs = if (parts.actions) metadata.arr("fabs") else emptyList()
        if (fabs.isNotEmpty()) header.addStacked(buttonRow(r, fabs), 8)
        for (banner in metadata.arr("banners")) header.addStacked(renderBanner(banner), 8)
        // Action-returned banners (UIIncrementDto.banners) render after the static ones.
        for (banner in r.ctx.actionBanners) header.addStacked(renderBanner(banner), 8)
        // The page's own header COMPONENTS (HeaderSupplier: a listing's drop zones, a summary band)
        // under the header texts — they were never drawn (drag-rows lost its three drop zones).
        val empty = com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode()
        for (c in slotComponents(metadata, "header")) header.addStacked(r.render(c, state ?: empty, data ?: empty), 8)
        if (sections.isNotEmpty()) header.addStacked(sectionTabs(r, sections, exprCtx), 8)
        return if (header.componentCount > 0) header else null
    }

    /** A part of the page (a MasterDetailView's `@DetailPart`) travels as a toolbar button that shows it. */
    private fun isSection(button: JsonNode) = button.text("actionId").startsWith("__md_pick:")

    /** The page's parts as tabs over the content: the primary one is on view (maybe none), choosing another runs its action. */
    private fun sectionTabs(r: ComponentRenderer, sections: List<JsonNode>, exprCtx: Map<String, Any?>): JComponent {
        val tabs = JBTabbedPane()
        for (s in sections) tabs.addTab(plain(Expressions.interpolate(s.text("label"), exprCtx)), JPanel().apply { isOpaque = false; preferredSize = java.awt.Dimension(0, 0) })
        val current = sections.indexOfFirst { it.text("buttonStyle").equals("primary", ignoreCase = true) }
        tabs.selectedIndex = current
        tabs.addChangeListener {
            val chosen = sections.getOrNull(tabs.selectedIndex)
            if (chosen != null && tabs.selectedIndex != current) ActionMenus.pressing(r.ctx)(chosen)
        }
        return tabs
    }

    /** The components a Page/Form carries in `metadata.<slot>` (`header` / `footer`). */
    internal fun slotComponents(metadata: JsonNode, slot: String): List<JsonNode> =
        metadata.path(slot).takeIf { it.isArray }?.filter { it.isObject && it.path("type").isTextual }.orEmpty()

    /** A page's footer components (HeaderSupplier's footer), stacked; null when it declares none. */
    fun footer(r: ComponentRenderer, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent? {
        val items = slotComponents(metadata, "footer")
        if (items.isEmpty()) return null
        val panel = verticalPanel(0)
        items.forEachIndexed { i, c -> panel.addStackedBetween(r.render(c, state, data), JBGap, first = i == 0) }
        return panel
    }

    /** Whether a page template owns the header (Form.noHeader — the Welcome page's hero, …). */
    fun ownsNoHeader(metadata: JsonNode) = metadata.bool("noHeader")
}
