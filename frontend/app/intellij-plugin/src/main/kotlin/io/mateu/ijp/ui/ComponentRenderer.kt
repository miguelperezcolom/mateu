package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.panels.VerticalLayout
import io.mateu.ijp.api.text
import io.mateu.ijp.state.AppContext
import java.awt.Font
import javax.swing.JComponent
import javax.swing.JPanel

/**
 * Central component dispatcher — Swing/IntelliJ-Platform port of the JavaFX `ComponentRenderer`.
 * Renders a node by `type` (ClientSide / ServerSide) and, for ClientSide, by `metadata.type`,
 * returning a [JComponent]. Recursion goes back through [render].
 */
class ComponentRenderer(val ctx: AppContext) {

    /**
     * How many Page / Form renders enclose the component being rendered. The host toolbar (editor
     * header) is the PAGE's: a listing nested in a record page (a loan's Documents) keeps its own
     * buttons on its own header — published, its "Delete selected" sat beside the record's Save.
     */
    var enclosingPages = 0
        private set

    private inline fun <T> insidePage(render: () -> T): T {
        enclosingPages++
        try { return render() } finally { enclosingPages-- }
    }

    /**
     * Route keys of the tabs holding the strip being rendered, outermost first (a holding tab
     * without a key is kept as null and skipped by [TabPaths]). Tab bodies render synchronously, so a
     * stack is enough — the IntelliJ twin of libs/mateu `withinTabKey`/`enclosingTabKeys`.
     */
    private val tabKeyScope = ArrayList<String?>()

    fun enclosingTabKeys(): List<String> = tabKeyScope.filterNotNull()

    fun <T> withinTabKey(key: String?, render: () -> T): T {
        tabKeyScope.add(key?.takeIf { it.isNotEmpty() })
        try { return render() } finally { tabKeyScope.removeAt(tabKeyScope.size - 1) }
    }

    /** Where the component being rendered sits (enclosing tab keys, page depth), for a LATER render. */
    class Scope internal constructor(internal val tabKeys: List<String?>, internal val pages: Int)

    fun scope(): Scope = Scope(ArrayList(tabKeyScope), enclosingPages)

    /**
     * Renders LATER as if still at [scope] (a lazy tab's body, built the first time it is selected):
     * its strips read their ancestors' keys and its toolbars their page depth as when it was declared.
     */
    fun <T> within(scope: Scope, render: () -> T): T {
        val keys = ArrayList(tabKeyScope)
        val pages = enclosingPages
        tabKeyScope.clear(); tabKeyScope.addAll(scope.tabKeys)
        enclosingPages = scope.pages
        try { return render() } finally {
            tabKeyScope.clear(); tabKeyScope.addAll(keys)
            enclosingPages = pages
        }
    }

    /**
     * Inside the list slot of a Collection Detail page (`collection-detail-list`, laid out by
     * PageTemplates): the collection beside the selected record. Its listing is the COLLECTION's —
     * it does not read the record (the artist's `name` filtered the artists down to that one) and
     * its rows open the record in place, beside it (a new tab repeated the page).
     */
    var inCollectionList = false
        private set

    fun render(component: JsonNode?, state: JsonNode, data: JsonNode): JComponent {
        if (component == null || component.isNull || component.isMissingNode) return JPanel()
        val collectionList = component.text("id") == "collection-detail-list" && !inCollectionList
        if (collectionList) inCollectionList = true
        val widget = try { when (component.text("type", "ClientSide")) {
            "ClientSide" -> renderClientSide(component, state, data)
            "ServerSide" -> ctx.loadServerSideComponent(component)
            else -> JBLabel(plain("Unknown component type: ${component.text("type")}"))
        } } finally { if (collectionList) inCollectionList = false }
        // Tag the widget with the wire component it rendered, so the visual-builder preview can map a
        // drop back to its YAML source (see DropTargeting). Unused/harmless outside the builder.
        widget.putClientProperty(io.mateu.ijp.contract.DropTargeting.WIRE_KEY, component)
        return widget
    }

    private fun renderClientSide(component: JsonNode, state: JsonNode, data: JsonNode): JComponent {
        val raw = component.path("metadata")
        // `${state.x}` in a component's texts (a record page's "Image: ${state.imageCredit}", an
        // avatar's `${state.image}`) reached the screen as typed: only the Page and field labels
        // were interpolated. The web interpolates these same keys.
        val metadata = INTERPOLATED_KEYS[raw.text("type")]
            ?.let { keys -> PageChrome.interpolated(raw, keys, PageChrome.exprContext(ctx, state, data)) }
            ?: raw
        return when (metadata.text("type")) {
            "App" -> renderApp(this, component, metadata)
            "Page" -> insidePage { renderPage(this, component, metadata, state, data) }
            "Form" -> { updateContext(component); insidePage { renderForm(this, component, metadata, state, data) } }
            "Crud" -> { updateContext(component); renderCrud(this, component, metadata, state, data) }
            "FormField" -> renderFormField(ctx, metadata, state, data)
            "CustomField" -> renderCustomField(this, component, metadata, state, data)
            "FormLayout" -> renderFormLayout(this, component, metadata, state, data)
            "VerticalLayout", "Scroller", "FullWidth", "Container", "Div" ->
                renderVBox(this, component, metadata, state, data)
            "FormRow" -> renderFormRow(this, component, metadata, state, data)
            "HorizontalLayout" -> renderHBox(this, component, metadata, state, data)
            "Button" -> renderButton(ctx, metadata)
            "ActionPanel" -> renderActionPanel(ctx, metadata)
            "RecordMerge" -> renderRecordMerge(ctx, metadata)
            "MatrixGrid" -> renderMatrixGrid(ctx, metadata, component.text("id"))
            "Map" -> renderMap(ctx, metadata)
            // A long paragraph WRAPS to its column (a one-line label cut "…link the museum's own image
            // URLs — never" mid-sentence at the card's edge); headings and short texts stay labels.
            // Its `${'$'}{state.x}` / `${'$'}{appState.x}` placeholders are resolved like a field label's —
            // without it the counter demo showed the literal "${'$'}{state.count}".
            "Text" -> io.mateu.ijp.state.Expressions.interpolate(
                metadata.text("text"),
                mapOf<String, Any?>("state" to ctx.currentComponentState, "appState" to ctx.appState, "route" to ctx.routeScope),
            ).let { text -> if (wrapsAsParagraph(metadata)) paragraph(text, metadata.text("size")) else
                JBLabel(plain(text)).also { label ->
                // IJ-11: a Text in an h1–h6 container is a HEADING (a wizard's title arrives as an
                // h2) — it rendered as body text. Bold and sized on the platform's title scale.
                headingScale(metadata.text("container"))?.let { scale ->
                    label.font = label.font.deriveFont(Font.BOLD, label.font.size2D * scale)
                }
                // Text size: xl/l/s/xs enlarge or reduce the font; m (or absent) applies nothing.
                when (metadata.text("size")) {
                    "xl" -> label.font = label.font.deriveFont(label.font.size2D * 1.5f)
                    "l" -> label.font = label.font.deriveFont(label.font.size2D * 1.25f)
                    "s" -> label.font = label.font.deriveFont(label.font.size2D * 0.875f)
                    "xs" -> label.font = label.font.deriveFont(label.font.size2D * 0.78f)
                }
                // variants: b = bold, i = italic (on top of a heading's own bold)
                val emphasis = textEmphasis(metadata.get("variants"))
                if (emphasis != Font.PLAIN) label.font = label.font.deriveFont(label.font.style or emphasis)
            } }
            // A horizontal divider line (<hr>) separating contents inside a section or form.
            "Separator" -> javax.swing.JSeparator()
            "FormSection" -> renderSection(this, component, metadata, state, data)
            "FormSubSection" -> renderSubSection(this, component, metadata, state, data)
            "Card" -> renderCard(this, component, metadata, state, data)
            "TabLayout" -> renderTabs(this, component, state, data)
            "AccordionLayout" -> renderAccordion(this, component, state, data)
            "SplitLayout" -> renderSplit(this, component, state, data)
            "Badge" -> renderBadge(metadata)
            "Anchor" -> renderAnchor(ctx, metadata)
            "ProgressBar" -> renderProgressBar(metadata, state)
            "DashboardLayout" -> renderDashboardLayout(this, component, metadata, state, data)
            "Scoreboard" -> renderScoreboard(this, component, state, data)
            // its texts are templates on a YAML page (`value: ${'$'}{state.budget}`), resolved like a Text's
            "MetricCard" -> renderMetricCard(this, withInterpolated(metadata, "title", "value", "unit", "timeframe", "trendLabel", "description"))
            "DashboardPanel" -> renderDashboardPanel(this, component, metadata, state, data)
            "Chart" -> renderChart(metadata, component.text("style"))
            "Markdown" -> renderMarkdown(metadata)
            "Code" -> renderCodeBlock(metadata) { render(it, state, data) }
            "HeroSection" -> renderHeroSection(this, component, metadata, state, data)
            "EmptyState" -> renderEmptyState(this, metadata)
            "Skeleton" -> renderSkeleton(metadata)
            "FoldoutLayout" -> renderFoldout(this, component, metadata, state, data)
            "Gantt" -> renderGantt(metadata, ctx)
            "PlanningBoard" -> renderPlanningBoard(this, metadata)
            "Kanban" -> renderKanban(this, metadata, component.text("id"))
            "Timeline" -> renderTimeline(this, metadata)
            "ProgressSteps" -> renderProgressSteps(metadata)
            "Stat" -> renderStat(this, metadata)
            "Calendar" -> renderCalendar(ctx, metadata)
            "PricingTable" -> renderPricingTable(this, metadata)
            "OrgChart" -> renderOrgChart(this, metadata)
            "Heatmap" -> renderHeatmap(metadata)
            "Funnel" -> renderFunnel(metadata)
            "TrendChart" -> renderTrendChart(metadata)
            "FeatureGrid" -> renderFeatureGrid(this, metadata)
            "Testimonials" -> renderTestimonials(metadata)
            "Faq" -> renderFaq(metadata)
            "CalloutCard" -> renderCalloutCard(this, metadata)
            "CommentThread" -> renderCommentThread(metadata)
            "FileList" -> renderFileList(this, metadata)
            "Checklist" -> renderChecklist(this, metadata)
            "ComparisonCard" -> renderComparisonCard(metadata)
            "EntityHeader" -> renderEntityHeader(this, metadata)
            "Meter" -> renderMeter(metadata)
            "TaskProgress" -> renderTaskProgress(this, metadata)
            "StatusList" -> renderStatusList(this, metadata)
            "BulletedList" -> renderBulletedList(metadata)
            "Notice" -> renderNotice(this, component, metadata, state, data)
            // DropZone: a titled panel accepting drops of dragged listing rows of its type.
            "DropZone" -> renderDropZone(this, component, metadata, state, data)
            // Popover: click (default) or hover/focus opens the content under the wrapped component.
            "Popover" -> renderPopover(this, metadata, state, data)
            "TaskQueue" -> renderTaskQueue(this, metadata)
            "ResourceGrid" -> renderResourceGrid(this, metadata)
            "OfferCard" -> renderOfferCard(this, metadata)
            "AddOnPicker" -> renderAddOnPicker(this, metadata)
            "Ledger" -> renderLedger(metadata)
            "PaymentPicker" -> renderPaymentPicker(this, metadata)
            "ProcessMonitor" -> renderProcessMonitor(this, metadata)
            "Image" -> renderStandaloneImage(withInterpolated(metadata, "src", "alt"), ctx.session.baseUrl, component.text("style"))
            // ── layouts ──
            "MasterDetailLayout" -> renderMasterDetail(this, component, state, data)
            "CarouselLayout" -> renderCarousel(this, component, metadata, state, data)
            "BoardLayout", "BoardLayoutRow", "BoardLayoutItem" -> renderBoard(this, component, metadata, state, data)
            "ContentLayout" -> renderContentLayout(this, component, metadata, state, data)
            "ResponsiveGrid" -> renderResponsiveGrid(this, component, metadata, state, data)
            "FormItem" -> renderFormItem(this, component, state, data)
            // A Tab / AccordionPanel outside its TabLayout / AccordionLayout.
            "Tab", "AccordionPanel" -> renderTitledChildren(this, component, metadata, state, data)
            // ── navigation ──
            "Breadcrumbs" -> renderBreadcrumbs(ctx, metadata)
            "MenuBar" -> renderMenuBar(ctx, metadata)
            "ContextMenu" -> renderContextMenu(this, metadata, state, data)
            "Directory" -> renderDirectory(ctx, metadata)
            // ── display ──
            "Grid" -> renderGrid(this, component, metadata, state, data)
            // A GridColumn outside its Grid: just its header text.
            "GridColumn" -> JBLabel(plain(metadata.text("label", metadata.text("id"))))
            // A column group outside its Grid/Crud: its header text (inside one it is flattened).
            "GridGroupColumn" -> JBLabel(plain(metadata.text("label", metadata.text("id"))))
            "VirtualList" -> renderVirtualList(component, metadata, state, data)
            "Avatar" -> renderAvatar(metadata, ctx.session.baseUrl)
            "AvatarGroup" -> renderAvatarGroup(metadata, ctx.session.baseUrl)
            "Icon" -> renderIcon(metadata)
            "Details" -> renderDetails(this, metadata, state, data)
            "Tooltip" -> renderTooltip(this, metadata, state, data)
            "Notification" -> renderNotification(metadata)
            "NotFound" -> renderNotFound(ctx, metadata)
            "CookieConsent" -> renderCookieConsent(metadata)
            "Element" -> renderElement(ctx, metadata)
            "Bpmn" -> renderBpmn(metadata)
            // editable: each edit writes the definition's JSON into the state under the component's id
            "Workflow" -> renderWorkflowEditor(ctx, component.text("id"), metadata.text("value"))
            "FormEditor" -> renderFormDefinitionEditor(ctx, component.text("id"), metadata.text("value"))
            // ── conversation ──
            "Chat" -> renderChat(ctx, metadata)
            "MessageList" -> renderMessageList(metadata)
            "MessageInput" -> renderMessageInput(ctx, metadata)
            // ── overlays met inline, islands ──
            "Dialog", "Drawer" -> renderInlineOverlay(ctx, component, state, data)
            "ConfirmDialog" -> renderConfirmDialog(this, component, metadata, state, data)
            "MicroFrontend" -> renderMicroFrontend(ctx, metadata)
            "CustomComponent" -> {
                // The per-renderer escape hatch (#14): a registered renderer paints it; otherwise
                // degrade to a visible placeholder that still shows the slotted children.
                val name = metadata.text("name")
                val kids = renderChildren(component, state, data)
                CustomComponentRegistry.resolve(name)?.invoke(metadata, kids)
                    ?: JPanel(VerticalLayout(JBGap)).also { panel ->
                        panel.add(JBLabel(plain("Custom component \"$name\" is not registered on this renderer")))
                        panel.add(kids)
                    }
            }
            else -> {
                val t = metadata.text("type")
                if (t.isNotBlank()) JBLabel(plain("Unsupported component: $t"))
                else renderChildren(component, state, data)
            }
        }
    }

    private fun updateContext(component: JsonNode) {
        val id = component.text("id")
        if (id.isNotBlank()) ctx.currentComponentId = id
    }

    /** [metadata] with these text members' `${'$'}{state.x}` / `${'$'}{appState.x}` resolved — an Image's
     *  `src: ${'$'}{state.imageLarge}` showed as a broken-image placeholder naming the template. */
    private fun withInterpolated(metadata: JsonNode, vararg keys: String): JsonNode {
        val obj = metadata as? com.fasterxml.jackson.databind.node.ObjectNode ?: return metadata
        if (keys.none { obj.path(it).isTextual && obj.path(it).asText().contains("\${") }) return metadata
        val exprCtx = mapOf<String, Any?>("state" to ctx.currentComponentState, "appState" to ctx.appState, "route" to ctx.routeScope)
        val copy = obj.deepCopy()
        for (k in keys) if (copy.path(k).isTextual) copy.put(k, io.mateu.ijp.state.Expressions.interpolate(copy.path(k).asText(), exprCtx))
        return copy
    }

    /** Render the `children` array as a vertical stack (fallback / generic container). */
    fun renderChildren(component: JsonNode, state: JsonNode, data: JsonNode): JComponent {
        val panel = JPanel(VerticalLayout(JBGap))
        val children = component.path("children")
        if (children.isArray) for (child in children) panel.add(render(child, state, data))
        return panel
    }
}

/** Past this many characters a body Text wraps instead of running past its column. */
internal const val PARAGRAPH_CHARS = 90

/** Whether a Text is a body paragraph long enough to wrap (never a heading). */
internal fun wrapsAsParagraph(metadata: JsonNode): Boolean =
    headingScale(metadata.text("container")) == null && metadata.text("text").length > PARAGRAPH_CHARS

/** Read-only text that wraps at its container's width, in the label's font and colour. */
/** Before a wrapping text has a width of its own, it is measured for a column this wide. */
internal const val ASSUMED_COLUMN_PX = 360

/**
 * The preferred size of a text that wraps: at most its current width (an assumed column while it has
 * none yet), with the height its text needs there. A stacked panel freezes a child's height when the
 * child is added — before any width exists — so measuring the UNWRAPPED line there left one line of
 * room and the rest of the paragraph was cut; measured for a column, it stays visible.
 */
internal fun wrappedPreferredSize(c: JComponent, natural: () -> java.awt.Dimension): java.awt.Dimension {
    // Once it has a width, it is always measured AT that width: an HTML pane's "natural" size is
    // the one of its LAST layout, so after a first measure in the assumed column it kept reporting
    // that narrow, tall shape (a 160px description wrapped at 360px on a 1400px page).
    val hasWidth = c.width > 0
    val w = if (hasWidth) c.width else com.intellij.util.ui.JBUI.scale(ASSUMED_COLUMN_PX)
    if (!hasWidth) {
        val unwrapped = natural()
        if (unwrapped.width <= w) return unwrapped
    }
    val keep = c.size
    c.setSize(w, Short.MAX_VALUE.toInt())
    val wrapped = natural()
    if (keep.width > 0) c.size = keep
    return java.awt.Dimension(if (hasWidth) minOf(wrapped.width, w) else w, wrapped.height)
}

internal fun paragraph(text: String, size: String = ""): JComponent = object : com.intellij.ui.components.JBTextArea(text) {
    override fun getPreferredSize(): java.awt.Dimension = wrappedPreferredSize(this) { super.getPreferredSize() }
}.apply {
    isEditable = false
    isOpaque = false
    lineWrap = true
    wrapStyleWord = true
    border = com.intellij.util.ui.JBUI.Borders.empty()
    font = com.intellij.util.ui.JBUI.Fonts.label().let { f ->
        when (size) {
            "xl" -> f.deriveFont(f.size2D * 1.5f)
            "l" -> f.deriveFont(f.size2D * 1.25f)
            "s" -> f.deriveFont(f.size2D * 0.875f)
            "xs" -> f.deriveFont(f.size2D * 0.78f)
            else -> f
        }
    }
    foreground = com.intellij.util.ui.UIUtil.getLabelForeground()
    getAccessibleContext().accessibleName = text
}

/** Per component type, the metadata texts that may carry `${…}` and are interpolated before rendering. */
internal val INTERPOLATED_KEYS: Map<String, List<String>> = mapOf(
    "Text" to listOf("text"),
    "Image" to listOf("src", "alt"),
    "Avatar" to listOf("name", "image"),
    // NOT Markdown: the web does not interpolate it, and code samples are full of `${…}` that must
    // show as written (`"Tips today: ${state.tips} €"` came out as "Tips today:  €")
    "Badge" to listOf("text"),
    "Anchor" to listOf("text", "url"),
    "Notice" to listOf("text"),
)

/** Font scale of a heading container (h1 → 1.6 … h6 → 1.0), or null when it is not a heading. */
internal fun headingScale(container: String): Float? = when (container.trim().lowercase()) {
    "h1" -> 1.6f
    "h2" -> 1.4f
    "h3" -> 1.25f
    "h4" -> 1.15f
    "h5" -> 1.05f
    "h6" -> 1.0f
    else -> null
}

/** A Text's wire `variants` as a font style mask: b → BOLD, i → ITALIC, none → PLAIN. */
internal fun textEmphasis(variants: com.fasterxml.jackson.databind.JsonNode?): Int {
    val names = variants?.takeIf { it.isArray }?.map { it.asText() }.orEmpty()
    return (if ("b" in names) Font.BOLD else 0) or (if ("i" in names) Font.ITALIC else 0)
}
