package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.openapi.ui.JBMenuItem
import com.intellij.openapi.ui.JBPopupMenu
import com.intellij.ui.SearchTextField
import com.intellij.ui.TableSpeedSearch
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBScrollPane
import com.intellij.ui.table.JBTable
import com.intellij.util.ui.JBUI
import io.mateu.ijp.api.arr
import io.mateu.ijp.api.bool
import io.mateu.ijp.api.displayString
import io.mateu.ijp.api.text
import java.awt.BorderLayout
import java.awt.Color
import java.awt.Component
import java.awt.FlowLayout
import java.awt.Font
import java.awt.event.MouseAdapter
import java.awt.event.MouseEvent
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JLabel
import javax.swing.JPanel
import javax.swing.JTable
import javax.swing.table.AbstractTableModel
import javax.swing.table.DefaultTableCellRenderer
import javax.swing.table.TableCellRenderer

/**
 * Crud — port of the JavaFX `CrudRenderer`. A [JBTable] whose columns come from `metadata.columns`
 * and whose rows come from the data fragment (`data.content[]`). Each column renders per its
 * `dataType`: `status` → a coloured badge, `actionGroup`/`menu`/`action` → row-action buttons, a
 * column carrying an `actionId` → a link, everything else → plain text. A double-click on a row
 * dispatches the row link action (e.g. `view`) which — on a listing hosted in the bottom tool window
 * — opens the detail in a central editor tab (see `AppContext.detailOpener`). Toolbar, search bar and
 * a pagination bar drive the usual `search`/`prevPage`/`nextPage` actions.
 */
fun renderCrud(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    // GridLayout.tree: hierarchical rows carrying a self-referential `children` list render as a
    // real JTree (double-click = the row link/select action). cards/list variants stay tables on
    // the desktop — the richer widget is the platform-appropriate adaptation.
    if (metadata.text("gridLayout") == "tree") return renderTreeCrud(r, component, metadata, state, data)
    val ctx = r.ctx
    // the list slot of a Collection Detail page: the collection, beside the record it opens
    val inCollectionList = r.inCollectionList
    val panel = JPanel(BorderLayout(0, JBUI.scale(JBGap)))
    // app-wide density (AppDto.density compact): tighter insets and rows
    val compact = ctx.session.compact
    panel.border = JBUI.Borders.empty(if (compact) 8 else 16)

    // ── header: title/subtitle + toolbar ──
    val header = verticalPanel(4)
    val title = metadata.text("title")
    if (title.isNotBlank()) {
        val l = JBLabel(plain(title))
        l.font = l.font.deriveFont(Font.BOLD, PageChrome.fontSize(18f))
        header.addStacked(l, 2)
    }
    val subtitle = metadata.text("subtitle")
    if (subtitle.isNotBlank()) {
        val l = JBLabel(plain(subtitle))
        l.foreground = ToneColors.secondaryText()
        header.addStacked(l, 4)
    }
    // Crud toolbar (New, export…) → the native host toolbar when available (tool window title).
    // `bulkBar` (backoffice §4): the actions that need a selection leave the toolbar for the bulk
    // bar above the rows; the others stay.
    val bulkBarAsked = metadata.bool("bulkBar")
    val (bulkActions, toolbar) = BulkBars.splitToolbar(metadata.arr("toolbar"), bulkBarAsked)
    // A listing inside a page keeps its buttons on its own header: the host toolbar is the page's.
    // §B: the toolbar's expressions see THIS listing's selected rows
    val toolbarListingId = component.text("id").ifBlank { metadata.text("id") }.ifBlank { null }
    if (toolbar.isNotEmpty() && (r.enclosingPages > 0 || !ctx.publishToolbar(toolbar, toolbarListingId))) header.addStacked(buttonRow(r, toolbar, toolbarListingId), 4)
    panel.add(header, BorderLayout.NORTH)

    // ── column specs ──
    val allSpecs = metadata.leafColumns().map { col ->
        val cm = col.path("metadata")
        val id = cm.text("id", col.text("id"))
        val label = cm.text("label", id)
        val dataType = cm.text("dataType")
        val actionId = cm.text("actionId")
        val text = cm.text("text")
        val kind = when {
            dataType == "status" -> ColKind.STATUS
            dataType == "bar" -> ColKind.BAR
            dataType == "actionGroup" || dataType == "menu" || dataType == "action" -> ColKind.ACTIONS
            actionId.isNotBlank() -> ColKind.LINK
            else -> ColKind.TEXT
        }
        ColSpec(
            id, label, kind, dataType, actionId, text, cm.bool("editable"), cm.text("editorType"),
            cm.text("stereotype"), cm.text("aggregate"),
            // @Tooltip("otherField") / a fixed width: the row field the cell shows on hover.
            tooltipPath = cm.text("tooltipPath"),
            // a field type's `tones` (value → success|warning|danger|info|neutral) for a status cell
            tones = StatusTones.tonesOf(cm),
            // an enum column's labels (IN_HOUSE → "In house"); the row keeps the raw value
            valueLabels = StatusTones.valueLabelsOf(cm),
            // @Line(n): n > 1 = drawn under the row as a «Label: value» pair (ListingLines)
            line = cm.path("line").takeIf { it.isNumber }?.asInt() ?: 1,
            // the column's wire metadata: cell tone rules (toneWhen), icons by value (ListingTones)
            meta = cm,
            // a @Lookup column draws the row's label (labelPath), the id stays the value (3.4)
            labelPath = cm.text("labelPath"),
        )
    }
    // The action id used to open a row's detail: the first link column (e.g. the id column's "view").
    val rowLinkActionId = allSpecs.firstOrNull { it.kind == ColKind.LINK }?.actionId ?: ""
    // Row actions live in the right-click context menu (the IDE way) — no button column in the table.
    val actionSpecs = allSpecs.filter { it.kind == ColKind.ACTIONS }
    // @Line: the table's columns are line 1; the columns of the other lines are drawn under each
    // row, spanning it (LinesTable below). The cards/list layout keeps every column on its card.
    // The cards/list layout draws them as the card's «Label: value» lines (not as ordinary fields).
    val multiLine = ListingLines.isMultiLine(allSpecs.filterNot { it.kind == ColKind.ACTIONS }.map { it.line })
    val tableDrawsLines = multiLine && !ListingCards.isCardLayout(metadata.text("gridLayout"))
    val isTableColumn = { s: ColSpec -> s.kind != ColKind.ACTIONS && (!multiLine || ListingLines.lineOf(s.line) == 1) }
    val specs = allSpecs.filter(isTableColumn)
    val allLineColumns = if (!multiLine) emptyList() else allSpecs.filterNot { it.kind == ColKind.ACTIONS }
        .map { ListingLines.Column(it.id, it.label, it.line, it.valueLabels) }
    val lineColumns = if (tableDrawsLines) allLineColumns else emptyList()
    val cardLineColumns = if (multiLine && !tableDrawsLines) allLineColumns else emptyList()

    // Back-office cells (wave 1 §2): parent-span grouping (groupDisplay "span": no heading rows, the
    // parent's columns blank below a group's first row) and row tones (rowToneWhen / rowStatusField).
    val spanGroups = GroupSpan.isSpan(metadata)
    val spanColumns = if (spanGroups) GroupSpan.columnsOf(metadata) else emptyList()
    // one mark per data row of the page on screen (model order), set by applyData
    var spanMarks: List<GroupSpan.Mark> = emptyList()
    val rowToned = metadata.path("rowToneWhen").let { it.isArray && it.size() > 0 } || metadata.text("rowStatusField").isNotBlank()
    val cellRuled = specs.any { it.meta.path("toneWhen").let { t -> t.isArray && t.size() > 0 } || it.meta.path("icons").isObject }
    // a blank parent cell: the row keeps its value, the cell draws none
    val blankRenderer = object : DefaultTableCellRenderer() {
        override fun setValue(value: Any?) { text = "" }
    }.apply { htmlDisabled() }
    val groupRule = com.intellij.ui.JBColor(Color(0x8C, 0x8C, 0x8C), Color(0x75, 0x75, 0x75))
    // each shown column's wire metadata (width / autoWidth / flexGrow), by model index like specs
    val specColumns = metadata.leafColumns().map { c -> c.path("metadata").takeIf { it.isObject } ?: c }.filterIndexed { i, _ -> isTableColumn(allSpecs[i]) }

    // @RestListing: the rows are fetched WHOLE (the plugin does not honour totalPath, and a source
    // answered from its SAMPLE cannot honour `${'$'}{state.page}` either), so search, filters, sort and
    // page apply in memory over the component state — the web's mateu-table-crud unpaged path.
    // `showRestPage` is bound once the data handler exists (below).
    val isRestListing = metadata.path("rowsSource").isObject
    val restPageSize = metadata.path("pageSize").asInt(0)
    val restServerPaged = isRestListing && ctx.session.sources.serverTotalPath(metadata.path("rowsSource")) != null && restPageSize > 0
    var restRowsAll: List<JsonNode> = emptyList()
    var showRestPage: () -> Unit = {}
    // What a search / filter / sort / page change does to a REST listing: ask the source again when
    // it pages on the SERVER (it declares a totalPath), re-slice the rows held otherwise.
    var refreshRest: () -> Unit = {}

    // Inline editing (@InlineEditing crud): committing an edited cell persists its row right away
    // through the crud's `update-row` action, like the web's renderEditableCell.
    val model = CrudTableModel(specs) { updatedRow ->
        ctx.runAction("update-row", mapOf("_editedRow" to updatedRow))
    }
    // Group headers / totals footer (synthetic, presentation-only rows) render bold on a tinted
    // background through a dedicated renderer, bypassing the per-column renderers/editors.
    val syntheticRenderer = SyntheticRowRenderer()
    val numberRenderer = NumberCellRenderer(money = false)
    val table = object : LinesTable(model, lineColumns, { modelRow -> model.rowAt(modelRow) }) {
        override fun getCellRenderer(row: Int, column: Int): TableCellRenderer {
            val m = getModel() as? CrudTableModel
            if (m != null && m.isSynthetic(convertRowIndexToModel(row))) return syntheticRenderer
            // span grouping: below a group's first row its parent columns are drawn blank (the row
            // keeps its data, selection, click and editing)
            if (spanGroups) {
                val mark = spanMarks.getOrNull(convertRowIndexToModel(row))
                val spec = specs.getOrNull(convertColumnIndexToModel(column))
                if (mark != null && spec != null && !mark.start && spec.id in mark.blank) return withLinesDescription(blankRenderer, column)
            }
            val own = super.getCellRenderer(row, column)
            // a numeric VALUE in a column typed as text: right-aligned and formatted (IJ-07)
            if (m != null && own !is NumberCellRenderer &&
                m.isNumberAt(convertRowIndexToModel(row), convertColumnIndexToModel(column))) return withLinesDescription(numberRenderer, column)
            return withLinesDescription(own, column)
        }

        // Cell tones, icons by value and row tones (ListingTones, the tone-rules corpus)
        override fun prepareRenderer(renderer: TableCellRenderer, row: Int, column: Int): Component {
            if (!rowToned && !cellRuled) return super.prepareRenderer(renderer, row, column)
            // a DefaultTableCellRenderer KEEPS a colour set on it for every later cell: start each
            // cell from the table's colours, so a toned cell or row does not tint the next ones
            (renderer as? DefaultTableCellRenderer)?.let { it.foreground = null; it.background = null }
            val c = super.prepareRenderer(renderer, row, column)
            val m = getModel() as? CrudTableModel ?: return c
            val modelRow = convertRowIndexToModel(row)
            val node = m.rowAt(modelRow) ?: return c
            val spec = specs.getOrNull(convertColumnIndexToModel(column)) ?: return c
            val selected = isRowSelected(row)
            val blanked = renderer === blankRenderer
            if (cellRuled && !blanked) decorateToneCell(c, renderer, spec.kind == ColKind.STATUS, spec.meta, spec.id, node, selected)
            if (rowToned && !selected) {
                ListingTones.rowTone(metadata, node)?.let { t ->
                    val tone = ToneColors.toneOf(t)
                    c.background = ToneColors.background(tone)
                    (c as? JComponent)?.let { jc ->
                        jc.isOpaque = true
                        // the coloured left edge of a toned row
                        if (column == 0) jc.border = javax.swing.BorderFactory.createCompoundBorder(
                            javax.swing.BorderFactory.createMatteBorder(0, JBUI.scale(3), 0, 0, ToneColors.solid(tone).first),
                            jc.border,
                        )
                    }
                }
            }
            return c
        }

        // span grouping: a group's first row carries a stronger top rule (never above the first row)
        override fun paintComponent(g: java.awt.Graphics) {
            super.paintComponent(g)
            if (!spanGroups || rowCount < 2) return
            val clip = g.clipBounds ?: java.awt.Rectangle(0, 0, width, height)
            val first = maxOf(1, rowAtPoint(java.awt.Point(0, clip.y)).takeIf { it >= 0 } ?: 1)
            val last = rowAtPoint(java.awt.Point(0, clip.y + clip.height)).takeIf { it >= 0 } ?: (rowCount - 1)
            val g2 = g.create()
            try {
                g2.color = groupRule
                for (r in first..last) {
                    val mark = spanMarks.getOrNull(convertRowIndexToModel(r)) ?: continue
                    if (!mark.start) continue
                    val y = super.getCellRect(r, 0, true).y
                    g2.fillRect(0, y - 1, width, JBUI.scale(2))
                }
            } finally {
                g2.dispose()
            }
        }

        // A column with a tooltipPath shows that field of the row on hover (multi-line as HTML);
        // the rest keep the default (the renderer's own tooltip, if any).
        override fun getToolTipText(e: MouseEvent): String? {
            linesToolTipAt(e.point)?.let { return it }
            val viewRow = rowAtPoint(e.point)
            val viewCol = columnAtPoint(e.point)
            if (viewRow >= 0 && viewCol >= 0) {
                val spec = specs.getOrNull(convertColumnIndexToModel(viewCol))
                if (spec != null && spec.tooltipPath.isNotBlank()) {
                    val row = (getModel() as? CrudTableModel)?.rowAt(convertRowIndexToModel(viewRow))
                    return Popovers.tooltipHtml(Popovers.cellTooltipText(row, spec.tooltipPath))
                }
            }
            return super.getToolTipText(e)
        }
    }
    table.plainCells()
    table.setShowGrid(true)
    table.rowHeight = JBUI.scale(if (compact) 22 else 30)
    table.putClientProperty("terminateEditOnFocusLost", true)
    // Speed search: type over the table to jump to matching rows (guarded: needs no full IDE, but
    // keep the render probe safe).
    runCatching { TableSpeedSearch.installOn(table) }

    // Empty listings show the wire's emptyStateMessage through the IDE's StatusText.
    table.emptyText.text = plain(listingEmptyMessage(null, metadata))

    // Per-user column personalization (show/hide via header right-click + native drag-reorder,
    // persisted per crud route). The identity/row-open column (first link column) is protected.
    run {
        val colIds = specs.map { it.id }
        val protectedIds = setOfNotNull(specs.firstOrNull { it.kind == ColKind.LINK }?.id)
        ColumnChooser.install(table, colIds, protectedIds, ctx.currentRoute)
    }

    // Bulk row selection (@RowsSelection crud): native JTable multi-selection; the selected row
    // objects (as they came off the wire — synthetic group/totals rows excluded) travel in the
    // component state under `crud_selected_items`, where rowsSelectedRequired actions expect them.
    if (metadata.bool("rowsSelectionEnabled") || bulkActions.isNotEmpty()) {
        table.rowSelectionAllowed = true
        table.selectionModel.selectionMode = javax.swing.ListSelectionModel.MULTIPLE_INTERVAL_SELECTION
        table.selectionModel.addListSelectionListener { e ->
            if (e.valueIsAdjusting) return@addListSelectionListener
            val items = table.selectedRows.toList()
                .mapNotNull { viewRow -> model.rowAt(table.convertRowIndexToModel(viewRow)) }
                .map { rowAsParams(ctx, it) }
            ctx.currentComponentState["crud_selected_items"] = items
            // the bulk buttons follow the selection (rowsSelectedRequired, `selectionCount` rules)
            ctx.refreshLiveActions()
        }
    }

    // @DragRows: the rows can be dragged onto a DropZone accepting this type (the selected rows,
    // or the one under the pointer); the zone runs its action with _draggedIds + _dragType.
    metadata.text("dragType").takeIf { it.isNotBlank() }?.let { dragType ->
        installRowDrag(table, dragType) { modelRow -> model.rowAt(modelRow) }
    }

    // Header click cycles the column sort (ascending → descending → none) and re-runs the search
    // with the Pageable shape [{field, direction}].
    run {
        val sortables = metadata.leafColumns().mapNotNull { col ->
            val cm = col.path("metadata")
            val id = cm.text("id", col.text("id"))
            if (cm.bool("sortable")) id to cm.text("sortingProperty").ifBlank { id } else null
        }.toMap()
        var sortField = ""
        var sortAscending = true
        table.tableHeader.addMouseListener(object : MouseAdapter() {
            override fun mouseClicked(e: MouseEvent) {
                val viewCol = table.columnModel.getColumnIndexAtX(e.x)
                if (viewCol < 0) return
                val spec = specs.getOrNull(table.convertColumnIndexToModel(viewCol)) ?: return
                val property = sortables[spec.id] ?: return
                when {
                    sortField != property -> { sortField = property; sortAscending = true }
                    sortAscending -> sortAscending = false
                    else -> sortField = ""
                }
                ctx.currentComponentState["sort"] =
                    if (sortField.isBlank()) emptyList<Any>()
                    else listOf(mapOf("field" to sortField, "direction" to if (sortAscending) "ascending" else "descending"))
                ctx.currentComponentState["page"] = 0
                if (isRestListing) refreshRest() else ctx.runAction("search", null, silent = true)
            }
        })
    }

    // Custom renderers only for STATUS/LINK; the rest use JTable's class-based defaults
    // (Boolean → checkbox, String → label), which also provide the inline-editing editors.
    for ((i, spec) in specs.withIndex()) {
        val column = table.columnModel.getColumn(i)
        when (spec.kind) {
            ColKind.STATUS -> column.cellRenderer = StatusCellRenderer(spec.tones, spec.valueLabels) { viewRow ->
                // a toned status column keeps its badge, in the tone its rules give (toneWhen)
                model.rowAt(table.convertRowIndexToModel(viewRow))?.let { ListingTones.cellTone(spec.meta, spec.id, it) }
            }
            // a Bar: the block on its track, in its tone (a trace's waterfall, a share, a progress)
            ColKind.BAR -> column.cellRenderer = BarCellRenderer()
            ColKind.LINK -> column.cellRenderer = LinkCellRenderer(spec.text, io.mateu.ijp.offline.OfflineTexts(io.mateu.ijp.ui.MoneyValues.uiLocale())["notSynced"])
            else -> if (spec.stereotype == "image" && !spec.editable) {
                // an image column shows the picture, not its url (the museums' works listed the
                // "https://ima…" text): a thumbnail, and rows tall enough to see it
                column.cellRenderer = ImageCellRenderer(ctx.session.baseUrl)
                table.rowHeight = maxOf(table.rowHeight, JBUI.scale(ImageCellRenderer.THUMB + 8))
                table.refreshLineHeights()
            } else if (isNumericColumn(spec.dataType, spec.stereotype) && !spec.editable) {
                column.cellRenderer = NumberCellRenderer(spec.dataType == "money" || spec.stereotype == "money")
            }
        }
    }
    // D-16: each header lines up with its cells (numbers to the end, checkboxes centred)
    ColumnAlign.alignHeaders(table) { modelCol -> specs.getOrNull(modelCol)?.headerAlign() ?: ColumnAlign.Align.START }

    // WHOLE-ROW OPEN (decision U1, see RowOpen): a navigable listing (rowRoute, or a `view`
    // column) opens the row's record from ANY non-display cell — a single click, or a double click
    // when the listing has multi-selection (there a single click means "select") — and with Enter
    // on the selected row. Display cells (an own-action link column, an inline editor) keep their
    // own click. A listing that is NOT navigable keeps the previous double-click: its first link
    // action, else the row's FIRST action — its primary (e.g. "Check-in" on the check-in board).
    val rowOpen = RowOpen.openOf(metadata.text("rowRoute"), allSpecs.map { it.rowOpenColumn() })
    val multiSelection = metadata.bool("rowsSelectionEnabled")
    // a row route reads the listing's scopes and resolves `./x` under the route on screen
    val rowRouteScope = RowOpen.Scope(state = state, data = data, route = ctx.routeScope)
    // Back + automatic previous / next (navigation in depth §5/§6, see CollectionMemory): the
    // collection is remembered as it is on screen when a row opens — its page, scroll and the row.
    val listingId = component.text("id", "crud")
    val filterIds = metadata.arr("filters").map { it.path("metadata").text("fieldId", it.text("fieldId")) }.filter { it.isNotBlank() }
    // the column that identifies (and opens) a row: the `view` link column, else the first link
    val idColumn = (allSpecs.firstOrNull { it.actionId == RowOpen.ROW_OPEN_ACTION_ID } ?: allSpecs.firstOrNull { it.kind == ColKind.LINK })?.id
    var pageNumberShown = 0
    var pageSizeShown = 0
    var totalShown: Long? = null
    // set by the REST block below: another page of a REST listing, read with this state
    var restPageOf: ((Int, Map<String, Any?>) -> Sideways.FetchedPage?)? = null
    val collectionKey = {
        val listingState = if (inCollectionList) collectionListState(ctx.currentComponentState, metadata.arr("filters")) else ctx.currentComponentState
        CollectionMemory.keyOf(ctx.currentRoute, listingId, listingState, filterIds)
    }
    val rememberOpen: (JsonNode, RowOpen.Target) -> Unit = remember@{ row, target ->
        val viewRows = (0 until table.rowCount).mapNotNull { model.rowAt(table.convertRowIndexToModel(it)) }
        if (viewRows.isEmpty()) return@remember
        val current = ctx.currentRoute
        val routeOf: ((JsonNode) -> String?)? = (rowOpen as? RowOpen.Open.Route)?.let { open ->
            { r: JsonNode -> RowOpen.routeOf(open.template, r, rowRouteScope, current)?.takeUnless { RowOpen.isExternal(it) } }
        }
        val shown = CollectionMemory.fetchedOf(viewRows, idColumn, idColumn, routeOf, totalShown)
        val page = Sideways.RememberedPage(
            shown.ids, shown.routes, shown.labels, pageNumberShown,
            pageSizeShown.takeIf { it > 0 } ?: viewRows.size, totalShown,
        )
        val stateNow = HashMap(ctx.currentComponentState)
        val restPage = restPageOf
        val fetcher: CollectionMemory.PageFetcher = if (restPage != null) {
            CollectionMemory.PageFetcher { n, search ->
                restPage(n, if (search != null) stateNow + ("searchText" to search) else stateNow)
            }
        } else {
            val call = ctx.requestSnapshot("search")
            val api = ctx.apiClient
            CollectionMemory.PageFetcher { n, search ->
                runCatching {
                    val state = call.state + ("page" to n) + (if (search != null) mapOf("searchText" to search) else emptyMap())
                    // like the web's replay: the search state also rides `_searchState`
                    val params: Map<String, Any?> = if (search != null) mapOf("crudId" to listingId, "_searchState" to state) else emptyMap()
                    val answer = api.runAction(
                        call.route, call.consumedRoute, "search", call.serverSideType, call.componentId,
                        state, call.appState, params, call.embeddedChrome,
                    )
                    CollectionMemory.searchAnswerOf(answer, listingId)?.let { (rows, total) ->
                        CollectionMemory.fetchedOf(rows, idColumn, idColumn, routeOf, total)
                    }
                }.getOrNull()
            }
        }
        val viewport = javax.swing.SwingUtilities.getAncestorOfClass(javax.swing.JViewport::class.java, table) as? javax.swing.JViewport
        ctx.session.collections.remember(
            collectionKey(), page, CollectionMemory.rowIdOf(row, idColumn).ifBlank { null },
            (target as? RowOpen.Target.Route)?.route, viewport?.viewPosition?.y ?: 0,
            inPlace = inCollectionList || ctx.opensRecordsInPlace, fetcher = fetcher,
        )
    }
    val openRow: (JsonNode) -> Unit = { row ->
        val target = RowOpen.targetOf(rowOpen, row, rowRouteScope, ctx.currentRoute)
        if (target is RowOpen.Target.Route || target is RowOpen.Target.Action) rememberOpen(row, target)
        when (target) {
            // like a server NavigateTo: a listing in the results panel opens the record in a central
            // tab and stays where it is (navigated in place, the record replaced the listing)
            // in a Collection Detail list the record opens HERE, beside the list (the page is both)
            is RowOpen.Target.Route -> if (inCollectionList) ctx.navigateInPlace(target.route) else ctx.openRoute(target.route)
            is RowOpen.Target.Url -> SafeHtml.browse(target.url) // refuses anything but http(s)/mailto
            is RowOpen.Target.Action -> ctx.runAction(target.actionId, rowAsParams(ctx, row))
            null -> Unit
        }
    }
    val specAt = { viewCol: Int -> if (viewCol < 0) null else specs.getOrNull(table.convertColumnIndexToModel(viewCol)) }
    table.addMouseListener(object : MouseAdapter() {
        override fun mouseClicked(e: MouseEvent) {
            if (e.button != MouseEvent.BUTTON1) return
            val viewRow = table.rowAtPoint(e.point)
            if (viewRow < 0) return
            val row = model.rowAt(table.convertRowIndexToModel(viewRow)) ?: return
            val spec = specAt(table.columnAtPoint(e.point))
            val modified = e.isControlDown || e.isShiftDown || e.isMetaDown || e.isAltDown
            if (rowOpen != null) {
                // a link cell with its OWN action does that action (the web's button column)
                if (!modified && e.clickCount == 1 && spec != null && spec.kind == ColKind.LINK &&
                    spec.actionId != RowOpen.ROW_OPEN_ACTION_ID) {
                    ctx.runAction(spec.actionId, rowAsParams(ctx, row))
                    return
                }
                if (RowOpen.clickOpens(rowOpen, spec?.rowOpenColumn(), e.clickCount, modified, multiSelection)) openRow(row)
                return
            }
            if (e.clickCount < 2) return
            if (rowLinkActionId.isNotBlank()) {
                ctx.runAction(rowLinkActionId, rowAsParams(ctx, row))
                return
            }
            val firstAction = actionSpecs.firstNotNullOfOrNull { s ->
                collectActions(row.path(s.id), s.dataType).firstOrNull()
            } ?: return
            val method = firstAction.text("methodNameInCrud")
            if (method.isNotBlank()) ctx.runAction("action-on-row-$method", mapOf("_clickedRow" to row))
        }
    })
    if (rowOpen != null) {
        // the hand cursor over the cells that open the row, the default one over display cells
        table.addMouseMotionListener(object : java.awt.event.MouseMotionAdapter() {
            override fun mouseMoved(e: MouseEvent) {
                val opens = table.rowAtPoint(e.point) >= 0 && !RowOpen.isDisplayColumn(specAt(table.columnAtPoint(e.point))?.rowOpenColumn())
                table.cursor = java.awt.Cursor.getPredefinedCursor(if (opens) java.awt.Cursor.HAND_CURSOR else java.awt.Cursor.DEFAULT_CURSOR)
            }
        })
        // Enter opens the selected row (JTable's default would just move to the next row)
        val enter = javax.swing.KeyStroke.getKeyStroke(java.awt.event.KeyEvent.VK_ENTER, 0)
        table.getInputMap(JComponent.WHEN_ANCESTOR_OF_FOCUSED_COMPONENT).put(enter, "mateuOpenRow")
        table.actionMap.put("mateuOpenRow", object : javax.swing.AbstractAction() {
            override fun actionPerformed(e: java.awt.event.ActionEvent?) {
                if (table.isEditing) { table.cellEditor?.stopCellEditing(); return }
                val viewRow = table.selectionModel.leadSelectionIndex.takeIf { it >= 0 } ?: table.selectedRow
                if (viewRow < 0 || viewRow >= table.rowCount) return
                model.rowAt(table.convertRowIndexToModel(viewRow))?.let(openRow)
            }
        })
        table.accessibleDescription(
            if (multiSelection) "Double-click a row or press Enter to open it" else "Click a row or press Enter to open it",
        )
    }

    // Right-click a row → context menu with the row link ("Open") + the row's column actions
    // (e.g. "Set as blue") — the IDE-native way to reach row actions.
    table.addMouseListener(object : MouseAdapter() {
        override fun mousePressed(e: MouseEvent) = maybePopup(e)
        override fun mouseReleased(e: MouseEvent) = maybePopup(e)
        private fun maybePopup(e: MouseEvent) {
            if (!e.isPopupTrigger) return
            val viewRow = table.rowAtPoint(e.point)
            if (viewRow < 0) return
            table.setRowSelectionInterval(viewRow, viewRow)
            val row = model.rowAt(table.convertRowIndexToModel(viewRow)) ?: return
            val menu = JBPopupMenu()
            if (rowOpen != null && RowOpen.targetOf(rowOpen, row, rowRouteScope, ctx.currentRoute) != null) {
                menu.add(JBMenuItem("Open").apply { addActionListener { openRow(row) } })
            } else if (rowLinkActionId.isNotBlank()) {
                menu.add(JBMenuItem("Open").apply {
                    addActionListener { ctx.runAction(rowLinkActionId, rowAsParams(ctx, row)) }
                })
            }
            // the row's actions (§B menu model: sections, separators, submenus, disabled with reason,
            // a confirmation asked first) — row data, so their enablement is the server's per row
            val rowActions = actionSpecs.flatMap { spec -> collectActions(row.path(spec.id), spec.dataType) }
                .filter { it.text("label", it.text("methodNameInCrud")).isNotBlank() }
            val entries = ActionTree.menuEntries(rowActions, ctx.actionScope())
            if (entries.isNotEmpty() && menu.componentCount > 0) menu.addSeparator()
            ActionMenus.fill(menu, entries) { a ->
                ctx.runAction("action-on-row-${a.text("methodNameInCrud")}", mapOf("_clickedRow" to row))
            }
            if (menu.componentCount > 0) menu.show(table, e.x, e.y)
        }
    })

    // ── pagination bar ──
    val pageInfo = JBLabel("")
    val stepRestPage = { delta: Int ->
        val current = (ctx.currentComponentState["page"] as? Number)?.toInt() ?: 0
        ctx.currentComponentState["page"] = (current + delta).coerceAtLeast(0)
        refreshRest()
    }
    // D-20: the platform's pager — square chevron icon buttons around "Page 1 of 20", each in the
    // Tab order with a name and a tooltip (a "‹ Prev" text button read as a web control)
    val prev = pagerButton(com.intellij.icons.AllIcons.General.ChevronLeft, "Previous page") {
        if (isRestListing) stepRestPage(-1) else ctx.runAction("prevPage", null)
    }
    val next = pagerButton(com.intellij.icons.AllIcons.General.ChevronRight, "Next page") {
        if (isRestListing) stepRestPage(1) else ctx.runAction("nextPage", null)
    }
    // The page size: the listing's declared default (CrudlDto.pageSize) unless the user picked one
    // (this picker, a saved view) — ListingControls, the listing-controls corpus.
    val declaredPageSize = metadata.path("pageSize").asInt(0)
    val listingTexts = ListingTexts.of()
    val pickedSize = { (ctx.currentComponentState["size"] as? Number)?.toInt() }
    // a REST listing without a declared size shows its rows whole unless the user picks one
    val restSize = { pickedSize()?.takeIf { it > 0 }?.coerceAtMost(ListingControls.MAX) ?: restPageSize }
    if (!isRestListing && declaredPageSize > 0) ctx.currentComponentState.putIfAbsent("size", declaredPageSize)
    var syncingSizes = false
    val sizePicker = com.intellij.openapi.ui.ComboBox<Int>()
    val refreshSizes = { current: Int? ->
        syncingSizes = true
        val options = ListingControls.sizeOptions(declaredPageSize, current)
        sizePicker.model = javax.swing.DefaultComboBoxModel(options.toTypedArray())
        sizePicker.selectedItem = current?.takeIf { it in options }
            ?: ListingControls.effectivePageSize(pickedSize(), null, declaredPageSize).takeIf { it in options }
        syncingSizes = false
    }
    refreshSizes(if (isRestListing) restSize().takeIf { it > 0 } else ListingControls.effectivePageSize(pickedSize(), null, declaredPageSize))
    sizePicker.addActionListener {
        if (syncingSizes) return@addActionListener
        val picked = sizePicker.selectedItem as? Int ?: return@addActionListener
        ctx.currentComponentState["size"] = picked
        ctx.currentComponentState["page"] = 0
        if (isRestListing) refreshRest() else ctx.runAction("search", null)
    }
    val sizeCaption = JBLabel(plain(listingTexts.rowsPerPage)).apply { foreground = ToneColors.secondaryText() }
    sizeCaption.labelling(sizePicker)
    val pager = JPanel(FlushFlowLayout(JBUI.scale(JBGap))).apply {
        isOpaque = false
        add(prev); add(pageInfo); add(next)
        add(sizeCaption); add(sizePicker)
    }

    val center = JPanel(BorderLayout(0, JBUI.scale(4)))
    center.isOpaque = false

    // ── search bar: the IDE's SearchTextField (magnifier, clear button, history popup) plus a
    //    collapsible "Filter by" panel with a type-specific widget per filter (smart search port) ──
    // a Filterable listing that is not Searchable still has its filter bar (no search box): the whole
    // bar used to hang on `searchable`, so its typed filters (ranges, multi-selects) had no widget
    val searchable = metadata.bool("searchable")
    if (searchable || metadata.arr("filters").isNotEmpty()) {
        val searchField = SearchTextField(true)
        searchField.textEditor.emptyText.text = "Search…"
        searchField.textEditor.columns = 24
        // IJ-03: empty text is not a name — the search box was announced as an unnamed edit field.
        val searchName = metadata.text("title").let { if (it.isBlank()) "Search" else "Search $it" }
        searchField.accessibleName(searchName)
        searchField.textEditor.accessibleName(searchName)

        var filterBar: FilterBar? = null
        // quick filters (mainFilter): inline beside the search box, out of the "Filter by" panel
        var quickBar: FilterBar? = null
        // a saved view's sort and page size, taken by the next search (a plain search resets them)
        var viewLayout: Map<String, Any?>? = null
        val doSearch = {
            searchField.addCurrentTextToHistory()
            ctx.currentComponentState["searchText"] = searchField.text
            ctx.currentComponentState["page"] = 0
            // a saved view's size, else the user's pick, else the listing's declared default
            ctx.currentComponentState["size"] = viewLayout?.let { SavedViews.pageSizeOf(it) }
                ?: ListingControls.effectivePageSize(pickedSize(), null, declaredPageSize)
            ctx.currentComponentState["sort"] = viewLayout?.let { SavedViews.sortOf(it) } ?: emptyList<Any>()
            viewLayout = null
            filterBar?.collectInto(ctx.currentComponentState)
            quickBar?.collectInto(ctx.currentComponentState)
            if (isRestListing) {
                // the size the listing is served at (or the user's pick), not the server listings' default
                if (restServerPaged) ctx.currentComponentState["size"] = restSize()
                refreshRest()
            } else ctx.runAction("search", null)
        }
        searchField.textEditor.addActionListener { doSearch() }
        val searchBar = JPanel(FlushFlowLayout(JBUI.scale(JBGap))).apply {
            isOpaque = false
            if (searchable) add(searchField)
        }

        val north = verticalPanel(0)
        north.addStacked(searchBar, 2)
        val filtersMeta = metadata.arr("filters")
        val split = ListingControls.split(filtersMeta, ctx.currentComponentState)
        if (split.inline.isNotEmpty()) {
            val quick = FilterBar(ctx, split.inline, inline = true, searchLabel = listingTexts.search) { doSearch() }
            quickBar = quick
            quick.applyValues(ctx.currentComponentState)
            searchBar.add(quick.panel)
        }
        if (split.panel.isNotEmpty()) {
            val bar = FilterBar(ctx, split.panel) { doSearch() }
            filterBar = bar
            // the bar's clear-all clears the quick filters too
            bar.alsoClear = { quickBar?.clear() }
            // the widgets show what the state already filters by (its values are collected again on every search)
            bar.applyValues(ctx.currentComponentState)
            searchBar.add(bar.toggle)
            north.addStacked(bar.panel, 2)
        }

        // Saved views: apply a named snapshot of {searchText + filters} into the widgets, then search.
        // Kept on the server (session.savedViewsServer) or in the IDE (SavedViews); a condition the
        // listing no longer has (a filter renamed or removed since) is dropped and the user is told.
        val viewScope = ctx.currentRoute
        val viewsServer = ctx.session.savedViewsServer
        val viewKeys = SavedViews.keysOf(filtersMeta)
        val tell = { text: String, variant: String -> ctx.session.notifier?.invoke(null, text, variant, null) }
        val applyView = { view: SavedViews.View, quiet: Boolean ->
            val (values, dropped) = SavedViews.reconcile(view, viewKeys)
            if (dropped.isNotEmpty() && !quiet) tell(SavedViews.staleText(MoneyValues.uiLocale(), view.name, dropped), "warning")
            searchField.text = values["searchText"]?.toString() ?: ""
            filterBar?.applyValues(values.filterKeys { it !in SavedViews.LAYOUT_KEYS })
            quickBar?.applyValues(values.filterKeys { it !in SavedViews.LAYOUT_KEYS })
            viewLayout = values
            doSearch()
        }
        // a change sent to the server (off the EDT); a refusal is shown with the server's words
        val onServer = { change: (SavedViews.Server) -> Unit ->
            val server = viewsServer!!
            ctx.session.executor.submit {
                runCatching { change(server) }.onFailure { e ->
                    javax.swing.SwingUtilities.invokeLater { tell(e.message ?: "The saved views could not be updated", "error") }
                }
            }
        }
        val viewsBtn = javax.swing.JButton("Views")
        val showViewsMenu = { views: List<SavedViews.View> ->
            val menu = com.intellij.openapi.ui.JBPopupMenu()
            for (view in views) {
                val sub = javax.swing.JMenu(plain(view.name + if (view.isDefault) "  ★" else ""))
                sub.add(javax.swing.JMenuItem("Apply").apply { addActionListener { applyView(view, false) } })
                sub.add(
                    javax.swing.JMenuItem(plain(if (view.isDefault) "Unset default" else "Set as default"))
                        .apply {
                            addActionListener {
                                if (viewsServer != null) onServer { it.toggleDefault(viewScope, view.name) }
                                else SavedViews.toggleDefault(viewScope, view.name)
                            }
                        },
                )
                sub.add(
                    javax.swing.JMenuItem("Rename…").apply {
                        addActionListener {
                            val newName = com.intellij.openapi.ui.Messages.showInputDialog(
                                null as com.intellij.openapi.project.Project?, "New name:", "Rename view", null, view.name, null,
                            )
                            if (newName != null && newName.isNotBlank() && newName.trim() != view.name) {
                                if (viewsServer != null) onServer { it.rename(viewScope, view.name, newName) }
                                else SavedViews.rename(viewScope, view.name, newName)
                            }
                        }
                    },
                )
                sub.add(
                    javax.swing.JMenuItem("Delete").apply {
                        addActionListener {
                            if (viewsServer != null) onServer { it.delete(viewScope, view.name) }
                            else SavedViews.delete(viewScope, view.name)
                        }
                    },
                )
                menu.add(sub)
            }
            if (views.isNotEmpty()) menu.addSeparator()
            menu.add(
                javax.swing.JMenuItem("Save current view…").apply {
                    addActionListener {
                        val name = com.intellij.openapi.ui.Messages.showInputDialog(
                            null as com.intellij.openapi.project.Project?, "View name:", "Save view", null,
                        )
                        if (name != null) {
                            val values = LinkedHashMap<String, Any?>()
                            if (searchField.text.isNotBlank()) values["searchText"] = searchField.text
                            filterBar?.collectInto(values)
                            quickBar?.collectInto(values)
                            // and the sort / page size the listing is showing
                            values.putAll(SavedViews.layoutValues(ctx.currentComponentState["sort"], ctx.currentComponentState["size"], ListingControls.defaultPageSize(declaredPageSize)))
                            if (viewsServer != null) onServer { it.save(viewScope, name, values) }
                            else SavedViews.save(viewScope, name, values)
                        }
                    }
                },
            )
            menu.show(viewsBtn, 0, viewsBtn.height)
        }
        viewsBtn.addActionListener {
            if (viewsServer == null) showViewsMenu(SavedViews.list(viewScope))
            else ctx.session.executor.submit {
                val views = viewsServer.load(viewScope)
                javax.swing.SwingUtilities.invokeLater { showViewsMenu(views) }
            }
        }
        searchBar.add(viewsBtn)

        center.add(north, BorderLayout.NORTH)

        // Auto-apply the default view once (guarded against the search re-render re-triggering it).
        if (ctx.currentComponentState["_defaultViewApplied"] != true) {
            if (viewsServer == null) {
                SavedViews.default(viewScope)?.let {
                    ctx.currentComponentState["_defaultViewApplied"] = true
                    applyView(it, true)
                }
            } else {
                ctx.currentComponentState["_defaultViewApplied"] = true
                ctx.session.executor.submit {
                    viewsServer.load(viewScope)
                    val preferred = viewsServer.default(viewScope) ?: return@submit
                    javax.swing.SwingUtilities.invokeLater {
                        // only if nothing was set meanwhile
                        if (searchField.text.isBlank() && viewKeys.none { ctx.currentComponentState[it] != null && it != "searchText" }) applyView(preferred, true)
                    }
                }
            }
        }
    }
    // GridLayout.masterDetail: table on the left, a read-only detail form of the selected row on
    // the right (a JBSplitter). Every other layout keeps the plain full-width table.
    val resultsHost = JPanel(BorderLayout()).apply { isOpaque = false }
    if (metadata.text("gridLayout") == "masterDetail") {
        val detail = JPanel(BorderLayout())
        detail.border = JBUI.Borders.emptyLeft(12)
        val hint = JBLabel("Select a row to see its details.")
        hint.foreground = ToneColors.secondaryText()
        detail.add(hint, BorderLayout.NORTH)
        table.selectionModel.addListSelectionListener { e ->
            if (e.valueIsAdjusting) return@addListSelectionListener
            val viewRow = table.selectedRow
            detail.removeAll()
            if (viewRow >= 0) {
                val row = model.rowAt(table.convertRowIndexToModel(viewRow))
                if (row != null) {
                    val form = verticalPanel(6)
                    for (spec in specs) {
                        val cell = JBLabel(plain(row.path(spec.id).displayString()))
                        val cap = JBLabel(plain(spec.label))
                        cap.foreground = ToneColors.secondaryText()
                        form.addStacked(cap, 0)
                        form.addStacked(cell, 6)
                    }
                    detail.add(JBScrollPane(form), BorderLayout.CENTER)
                }
            } else {
                detail.add(hint, BorderLayout.NORTH)
            }
            detail.revalidate(); detail.repaint()
        }
        val splitter = com.intellij.ui.OnePixelSplitter(false, 0.55f)
        splitter.firstComponent = JBScrollPane(table)
        splitter.secondComponent = detail
        resultsHost.add(splitter, BorderLayout.CENTER)
    } else if (ListingCards.isCardLayout(metadata.text("gridLayout"))) {
        // GridLayout.cards / list: the rows as cards (a hero search's results); the table stays the
        // model, so search, paging and sort keep working on it
        val open: ((Int) -> Unit)? = when {
            rowOpen != null -> { i -> model.rowAt(i)?.let(openRow) }
            rowLinkActionId.isNotBlank() -> { i -> model.rowAt(i)?.let { ctx.runAction(rowLinkActionId, rowAsParams(ctx, it)) } }
            else -> null
        }
        val images = specs.withIndex().filter { it.value.stereotype == "image" }.map { it.index }.toSet()
        // @Line(n > 1) columns: the card's «Label: value» lines, under its fields
        val extraLines: ((Int) -> List<List<ListingLines.Pair>>)? = if (cardLineColumns.isEmpty()) null
        else { i -> model.rowAt(i)?.let { ListingLines.rowLines(cardLineColumns, it) } ?: emptyList() }
        val cards = ListingCards.panel(model, metadata.text("gridLayout") == "list", { !model.isSynthetic(it) }, open, images, ctx.session.baseUrl, extraLines)
        // inside a page the page scrolls: a scroll pane of its own collapsed to a strip there
        resultsHost.add(if (r.enclosingPages > 0) cards else JBScrollPane(cards).apply { border = null }, BorderLayout.CENTER)
    } else {
        resultsHost.add(RowsScrollPane(table), BorderLayout.CENTER)
    }
    // §3 summary band: the search answer's `summary`, above the grid (or below it with
    // summaryPosition "bottom"); replaced on every search, hidden when an answer carries none
    val summaryBand = SummaryBandPanel()
    val summaryAtBottom = metadata.text("summaryPosition") == "bottom"
    if (summaryAtBottom) resultsHost.add(summaryBand, BorderLayout.SOUTH)
    // the bulk bar, just above the rows, while some are selected (synthetic group/total rows are
    // not records: they do not count)
    val bulkBar = if (bulkActions.isNotEmpty()) {
        ctx.currentComponentState["crud_selected_items"] = emptyList<Any?>()
        BulkBar(ctx, bulkActions, toolbarListingId,
            count = { table.selectedRows.count { model.rowAt(table.convertRowIndexToModel(it)) != null } },
            clear = { table.clearSelection() })
    } else null
    // BorderLayout holds one component per side: the summary band over the bulk bar
    val north = listOfNotNull(if (summaryAtBottom) null else summaryBand, bulkBar)
    when (north.size) {
        1 -> resultsHost.add(north[0], BorderLayout.NORTH)
        2 -> resultsHost.add(javax.swing.JPanel(BorderLayout()).apply {
            isOpaque = false
            add(north[0], BorderLayout.NORTH)
            add(north[1], BorderLayout.SOUTH)
        }, BorderLayout.NORTH)
    }
    // `preSearch` (the smart-search page's "dashboard"): shown IN PLACE of the results until this
    // listing's first search answers; from then on the results own the spot for good (a later
    // empty answer shows the normal empty state). Remembered in the component state so a
    // re-render of the crud does not bring it back.
    val preSearchKey = PageSlots.preSearchDoneKey(component.text("id"))
    var preSearchShown = PageSlots.showsPreSearch(metadata, ctx.currentComponentState[preSearchKey] == true)
    if (preSearchShown) {
        val pre = verticalPanel()
        for (node in metadata.arr("preSearch")) pre.addStacked(r.render(node, state, data), JBGap)
        center.add(JBScrollPane(pre).apply { border = null }, BorderLayout.CENTER)
        pager.isVisible = false
    } else {
        center.add(resultsHost, BorderLayout.CENTER)
    }
    center.add(pager, BorderLayout.SOUTH)
    panel.add(center, BorderLayout.CENTER)
    val leavePreSearch = {
        if (preSearchShown) {
            preSearchShown = false
            ctx.currentComponentState[preSearchKey] = true
            (center.layout as BorderLayout).getLayoutComponent(BorderLayout.CENTER)?.let { center.remove(it) }
            center.add(resultsHost, BorderLayout.CENTER)
            pager.isVisible = true
            center.revalidate()
            center.repaint()
        }
    }

    // ── data handler: initial data + async search results land here ──
    val groupBy = metadata.text("groupBy")
    // Back: the first rows this drawing gets restore the return the collection awaits (once)
    var returnChecked = false
    val restoreReturn = { back: CollectionMemory.Return ->
        javax.swing.SwingUtilities.invokeLater {
            table.revalidate()
            javax.swing.SwingUtilities.invokeLater { CollectionReturn.restore(table, back) { model.rowAt(it)?.let { r -> CollectionMemory.rowIdOf(r, idColumn) } } }
        }
    }
    val applyData = { d: JsonNode ->
        if (PageSlots.isListingAnswer(d)) leavePreSearch()
        // The listing envelope (the object carrying `page` — plus `aggregates`/`groups` when the
        // crud is grouped/aggregated); `eff` is the page itself.
        // (a page that pushes this listing's rows carries them under its id — a collection-detail page)
        val crudNode = DatasetTree.ownListing(d, component.text("id"))
        val listing = if (!crudNode.path("page").isMissingNode && !crudNode.path("page").isNull) crudNode else d
        val eff = listing.path("page").let { if (!it.isMissingNode && !it.isNull) it else d }
        val rows = extractRows(eff)
        // the page on screen, for the desktop MCP server's screen summary
        ctx.noteListingPage(component.text("id"), listing)
        // span grouping draws no heading rows: the marks say which parent cells are blank
        spanMarks = if (spanGroups) GroupSpan.marks(groupBy, spanColumns, rows) else emptyList()
        model.setEntries(buildEntries(rows, specs, if (spanGroups) "" else groupBy, listing, allSpecs.firstOrNull { it.id == groupBy }?.label))
        summaryBand.show(listing.path("summary"))
        // the listing's own empty message travels in its search answer (ListingData.emptyStateMessage)
        table.emptyText.text = plain(listingEmptyMessage(listing, metadata))
        // `width` / `@ColumnWidth("auto")` (autoWidth) / flexGrow 0 — the desktop ignored them all;
        // an auto column needs its rows to measure, so the plan is applied on every page
        GridTables.applyWidths(table, specColumns)
        // a listing stacked in a page froze its height when it was still empty: grow it to its rows
        regrowStacked(resultsHost)
        val total = eff.path("totalElements").asLong(rows.size.toLong())
        val pageNumber = eff.path("pageNumber").asInt(0)
        val pageSize = eff.path("pageSize").asInt(10).coerceAtLeast(1)
        val totalPages = if (total == 0L) 1 else ((total + pageSize - 1) / pageSize).toInt()
        pageNumberShown = pageNumber
        pageSizeShown = pageSize
        totalShown = total
        if (rows.isNotEmpty() && !returnChecked) {
            returnChecked = true
            ctx.session.collections.takeReturn(collectionKey())?.let { restoreReturn(it) }
        }
        pageInfo.text = pagerText(pageNumber, totalPages, total)
        if (sizePicker.selectedItem != pageSize) refreshSizes(pageSize)
        prev.isEnabled = pageNumber > 0
        next.isEnabled = pageNumber + 1 < totalPages
    }
    ctx.registerDataHandler("crud") { applyData(it) }
    // inside a plain island the search answer targets the island: register under its id too, or
    // the last listing on the page took every island's rows
    ctx.currentIslandId?.let { islandId -> ctx.registerDataHandler(islandId) { applyData(it) } }
    // Seed with any data already present on this fragment.
    if (!data.isNull && !data.isMissingNode) applyData(data)

    // @RestListing: rows fetched CLIENT-SIDE from an arbitrary REST endpoint instead of the server
    // `search` action. Declarative listings get no server OnLoad trigger, so self-fetch on mount:
    // map each JSON item into a row object keyed by column id and feed it through applyData.
    val rowsSource = metadata.path("rowsSource")
    if (rowsSource.isObject) {
        // Resolve a catalogue `ref` so url, itemsPath and the proxy flag come from the resolved source.
        val rowsResolved = ctx.session.sources.resolveRestSource(rowsSource)
        val columnIds = metadata.leafColumns()
            .map { it.path("metadata").text("id", it.text("id")) }
            .filter { it.isNotBlank() }
        // The fields a row keeps: its columns, the fields a column reads beside its own (a primary
        // cell's caption and leading picture, a tooltip) and the ones the rowRoute needs — its record
        // id, which nobody declares as a column. Mapped to the columns alone, `artworks/${'$'}{row.id}`
        // never resolved and a click on a row opened nothing.
        val rowFields = LinkedHashSet<String>().apply {
            addAll(columnIds)
            for (col in metadata.leafColumns()) {
                val cm = col.path("metadata")
                for (k in listOf("captionPath", "leadingPath", "tooltipPath", "labelPath")) cm.text(k).takeIf { it.isNotBlank() }?.let(::add)
            }
            addAll(RowOpen.rowRouteFields(metadata.text("rowRoute")))
        }
        val mapper = ctx.session.mapper
        val crudId = component.text("id", "crud")
        val filtersMeta = metadata.arr("filters")
        val pageSize = restPageSize
        val totalPath = ctx.session.sources.serverTotalPath(rowsSource)
        showRestPage = {
            val p = RestListing.page(restRowsAll, columnIds, filtersMeta, ctx.currentComponentState, restSize())
            applyData(restEnvelope(mapper, p.content, p.totalElements.toLong(), p.pageSize, p.pageNumber))
        }
        // the pager numbers its pages with the size the listing is served at: every request names it
        if (totalPath != null && pageSize > 0) ctx.currentComponentState.putIfAbsent("size", restSize())
        // a REST answer → the listing's rows (its own fields) and the server's total, when it pages
        val rowsOfAnswer = { json: JsonNode ->
            val arr = RestFetch.valueAtPath(json, rowsResolved.text("itemsPath"))
            val rows = ArrayList<JsonNode>()
            if (arr != null && arr.isArray) for (item in arr) {
                val rowNode = mapper.createObjectNode()
                for (f in rowFields) RestFetch.valueAtPath(item, f)?.let { rowNode.replace(f, it) }
                rows.add(rowNode)
            }
            val total = totalPath?.let { RestFetch.valueAtPath(json, it) }
                ?.takeIf { it.isNumber || it.isTextual }?.asText()?.toLongOrNull()
            rows to total
        }
        // another page, for the automatic previous / next of a record opened from here: the source
        // asked for it when it pages on the server, else sliced from the rows held
        val routeAt = { current: String ->
            (rowOpen as? RowOpen.Open.Route)?.let { open ->
                { r: JsonNode -> RowOpen.routeOf(open.template, r, rowRouteScope, current)?.takeUnless { RowOpen.isExternal(it) } }
            }
        }
        restPageOf = if (totalPath != null) {
            val call = ctx.requestSnapshot("__restfetch__")
            val current = ctx.currentRoute
            val routeScopeNow = ctx.routeScope
            val proxied = ctx.session.sources.viaProxy(rowsSource)
            val api = ctx.apiClient
            val sources = ctx.session.sources
            ({ n: Int, stateAt: Map<String, Any?> ->
                runCatching {
                    val st = stateAt + ("page" to n)
                    val json = if (proxied) {
                        api.runAction(call.route, call.consumedRoute, "__restfetch__", call.serverSideType, call.componentId,
                            st, call.appState, mapOf("_sourceKind" to "rows", "_sourceId" to crudId), call.embeddedChrome)
                            .path("appData").path("_restfetch")
                    } else RestFetch.fetch(api, rowsSource, mapOf("state" to st, "appState" to call.appState, "route" to routeScopeNow), sources)
                    val (rows, total) = rowsOfAnswer(json)
                    CollectionMemory.fetchedOf(rows, idColumn, idColumn, routeAt(current), total)
                }.getOrNull()
            })
        } else {
            val current = ctx.currentRoute
            ({ n: Int, stateAt: Map<String, Any?> ->
            val held = restRowsAll
            val p = RestListing.page(held, columnIds, filtersMeta, stateAt + ("page" to n), pageSize)
            if (p.pageNumber != n) null
            else CollectionMemory.fetchedOf(p.content, idColumn, idColumn, routeAt(current), p.totalElements.toLong())
            })
        }
        // an answer to an older request (a fast second Next) is dropped
        var requestSeq = 0
        val fetchRows: () -> Unit = {
            val seq = ++requestSeq
            val listingState = if (inCollectionList) collectionListState(ctx.currentComponentState, filtersMeta) else ctx.currentComponentState
            val exprCtx = mapOf<String, Any?>("state" to listingState, "appState" to ctx.appState, "route" to ctx.routeScope)
            ctx.session.executor.submit {
                try {
                    // Proxy mode: route through the Mateu server via __restfetch__ (no CORS, secrets
                    // server-side); direct fetch otherwise. Both resolve to the same JSON.
                    // A sampled source (sample mode) is never proxied: RestFetch.fetch answers it from the sample.
                    val json = if (ctx.session.sources.viaProxy(rowsSource)) {
                        // offline operation answers a dataset's rows here too (the direct leg: in RestFetch)
                        ctx.apiClient.interceptRest(RestFetch.restCall(rowsSource, ctx.session.sources.resolveRestSource(rowsSource), "GET", exprCtx, ctx.session.sources)) {
                            ctx.fetchViaProxy("rows", crudId)
                        }
                    } else RestFetch.fetch(ctx.apiClient, rowsSource, exprCtx, ctx.session.sources)
                    val (rows, total) = rowsOfAnswer(json)
                    javax.swing.SwingUtilities.invokeLater {
                        if (seq != requestSeq) return@invokeLater
                        restRowsAll = rows
                        if (totalPath != null) {
                            // the server paged: these rows ARE the page, and the total is its answer
                            val page = (ctx.currentComponentState["page"] as? Number)?.toInt() ?: 0
                            applyData(restEnvelope(mapper, rows, total ?: rows.size.toLong(),
                                restSize().takeIf { it > 0 } ?: rows.size.coerceAtLeast(1), page))
                        } else {
                            showRestPage()
                        }
                    }
                } catch (t: Throwable) {
                    println("[Mateu] external rows fetch failed: ${t.message}")
                }
            }
        }
        refreshRest = if (totalPath != null) fetchRows else ({ showRestPage() })
        fetchRows()
    }

    return panel
}

/** The listing envelope applyData reads: `{page: {content, totalElements, pageSize, pageNumber}}`. */
/**
 * What a Collection Detail list reads of the page state: ITS inputs — the search, the page, the size,
 * the sort and its own filters (a range's `_from` / `_to` too). The rest is the selected record's: the
 * artist's `name` was read by the artists source as its name filter, so the list showed that artist only.
 */
internal fun collectionListState(state: Map<String, Any?>, filtersMeta: List<JsonNode>): Map<String, Any?> {
    val filterIds = filtersMeta.map { it.text("fieldId") }.filter { it.isNotBlank() }
    val own = setOf("searchText", "page", "size", "sort") + filterIds.flatMap { listOf(it, "${it}_from", "${it}_to") }
    return state.filterKeys { it in own }
}

private fun restEnvelope(mapper: com.fasterxml.jackson.databind.ObjectMapper, rows: List<JsonNode>, total: Long, pageSize: Int, pageNumber: Int): JsonNode {
    val page = mapper.createObjectNode()
    page.replace("content", mapper.createArrayNode().also { arr -> rows.forEach { arr.add(it) } })
    page.put("totalElements", total)
    page.put("pageSize", pageSize)
    page.put("pageNumber", pageNumber)
    return mapper.createObjectNode().also { it.replace("page", page) }
}

@Suppress("UNCHECKED_CAST")
private fun rowAsParams(ctx: io.mateu.ijp.state.AppContext, row: JsonNode): Map<String, Any?> =
    ctx.mapper.convertValue(row, Map::class.java) as Map<String, Any?>

private enum class ColKind { TEXT, STATUS, LINK, ACTIONS, BAR }

private val NUMERIC_TYPES = setOf("integer", "int", "long", "number", "double", "float", "decimal", "BigDecimal", "money")

/** Whether a listing column holds numbers (by wire dataType / money stereotype). */
internal fun isNumericColumn(dataType: String, stereotype: String): Boolean =
    dataType in NUMERIC_TYPES || stereotype == "money" || stereotype == "currency"

/**
 * The pager's caption: "Page 1 of 20 · 200 items" (it used to carry leading spaces as its gap), in
 * the UI's language ([ChromeLanguage]: the app's locale, else the IDE's).
 */
internal fun pagerText(
    pageNumber: Int,
    totalPages: Int,
    total: Long,
    locale: java.util.Locale? = MoneyValues.uiLocale(),
): String = ChromeLanguage.pick(locale, PAGER_CAPTIONS)(pageNumber + 1, totalPages, total)

/** page, pages, total → caption, per language (the singular for exactly one item). */
private val PAGER_CAPTIONS: Map<String, (Int, Int, Long) -> String> = mapOf(
    "en" to { p, n, t -> "Page $p of $n · ${if (t == 1L) "1 item" else "$t items"}" },
    "es" to { p, n, t -> "Página $p de $n · ${if (t == 1L) "1 elemento" else "$t elementos"}" },
    "fr" to { p, n, t -> "Page $p sur $n · ${if (t == 1L) "1 élément" else "$t éléments"}" },
    "de" to { p, n, t -> "Seite $p von $n · ${if (t == 1L) "1 Eintrag" else "$t Einträge"}" },
    "pt" to { p, n, t -> "Página $p de $n · ${if (t == 1L) "1 item" else "$t itens"}" },
    "it" to { p, n, t -> "Pagina $p di $n · ${if (t == 1L) "1 elemento" else "$t elementi"}" },
)

/**
 * A pager button the IntelliJ way: a square icon button (the L&F's 72 px minimum made "‹ Prev" a
 * wide web-style control), focusable — it sits in the Tab order and Space/Enter press it — named for
 * a screen reader and with a tooltip.
 */
internal fun pagerButton(icon: javax.swing.Icon, name: String, onPress: () -> Unit): JButton = JButton(icon).apply {
    putClientProperty("JButton.buttonType", "square")
    isFocusable = true
    toolTipText = plainTip(name)
    getAccessibleContext().accessibleName = name
    addActionListener { onPress() }
}

/**
 * The text of a numeric cell: grouped digits in the user's locale, no spurious ".0" on whole
 * numbers, two decimals for money. "650.0" (the raw double) made a column of prices read as code.
 */
internal fun formatNumberCell(raw: String, money: Boolean, locale: java.util.Locale = MoneyValues.uiLocale()): String {
    val n = raw.trim().toBigDecimalOrNull() ?: return raw
    val f = java.text.NumberFormat.getNumberInstance(locale)
    if (money) { f.minimumFractionDigits = 2; f.maximumFractionDigits = 2 } else { f.maximumFractionDigits = 6 }
    return f.format(n)
}

/**
 * IJ-07: numbers right-aligned so their magnitudes line up — a left-aligned column of numbers
 * cannot be compared at a glance (Few, "Show Me the Numbers": align numbers on the right) — and
 * formatted with [formatNumberCell].
 */
/**
 * What an empty listing says: the message its search answer carries next to the page
 * (`ListingData.emptyStateMessage`), else the listing's metadata, else "No data". Reading the
 * metadata alone, a listing answering "Pick a warehouse on the header" showed "No data".
 */
internal fun listingEmptyMessage(listing: JsonNode?, metadata: JsonNode): String {
    val own = listing?.path("emptyStateMessage")?.takeIf { it.isTextual }?.asText().orEmpty()
    if (own.isNotBlank()) return own
    return metadata.path("emptyStateMessage").takeIf { it.isTextual }?.asText().orEmpty().ifBlank { "No data" }
}

internal class NumberCellRenderer(private val money: Boolean) : DefaultTableCellRenderer() {
    init { horizontalAlignment = javax.swing.SwingConstants.RIGHT; htmlDisabled() }
    override fun setValue(value: Any?) {
        text = value?.toString()?.let { if (it.isBlank()) it else formatNumberCell(it, money) } ?: ""
    }
}

private data class ColSpec(
    val id: String,
    val label: String,
    val kind: ColKind,
    val dataType: String,
    val actionId: String,
    val text: String,
    val editable: Boolean = false,
    val editorType: String = "",
    val stereotype: String = "",
    val aggregate: String = "",
    val tooltipPath: String = "",
    val tones: Map<String, String> = emptyMap(),
    val valueLabels: Map<String, String> = emptyMap(),
    val line: Int = 1,
    val meta: JsonNode = com.fasterxml.jackson.databind.node.MissingNode.getInstance(),
    /** A @Lookup column: the row key with the label to draw ("teamId-label"); blank = the value. */
    val labelPath: String = "",
) {
    /** What the whole-row-open rule reads of this column (RowOpen.isDisplayColumn). */
    fun rowOpenColumn() = RowOpen.Column(dataType = dataType, stereotype = stereotype, actionId = actionId, editable = editable)

    /** Where the header sits: where the cells sit (an inline-edited number keeps the text editor's start). */
    fun headerAlign(): ColumnAlign.Align = when {
        kind != ColKind.TEXT -> ColumnAlign.Align.START
        editable && isNumericColumn(dataType, stereotype) -> ColumnAlign.Align.START
        editorType == "boolean" -> ColumnAlign.Align.CENTER
        else -> ColumnAlign.of(dataType, stereotype)
    }
}

// ── listing groups + aggregates (replicates the web's listingGroups.ts rules) ────────────

/** A table row: real wire data, or a synthetic (presentation-only) group header / totals row. */
private sealed interface RowEntry
private class DataRow(val node: JsonNode) : RowEntry
private class SyntheticRow(val cells: Map<String, String>) : RowEntry

private fun JsonNode?.groupKeyString(): String =
    if (this == null || isNull || isMissingNode) "" else asText("")

/**
 * Formats an aggregate value like the matching cells do: money dataType/stereotype → the UI's
 * locale with exactly 2 fraction digits; 'count' → integer; else default locale, max 2 decimals.
 */
private fun formatAggregate(value: Double, spec: ColSpec): String {
    if (spec.dataType == "money" || spec.stereotype == "money") {
        return MoneyValues.numberText(value)
    }
    if (spec.aggregate == "count") {
        return java.text.NumberFormat.getIntegerInstance(MoneyValues.uiLocale()).format(Math.round(value))
    }
    val nf = java.text.NumberFormat.getNumberInstance(MoneyValues.uiLocale())
    nf.maximumFractionDigits = 2
    return nf.format(value)
}

/**
 * Walks the (group-sorted) page rows inserting a group header wherever the `groupBy` value
 * changes — "value (count)" in the FIRST column, named by the group column's label ("Currency: EUR
 * (3)") when that is another column (a group column at the end of a wide table left the header
 * looking empty, its text scrolled out of view; mirror of libs/mateu listingGroups.ts) —, each
 * group's formatted aggregate in aggregated columns — and appends a totals footer
 * when any column has an aggregate AND the listing data carries `aggregates`.
 */
private fun buildEntries(
    rows: List<JsonNode>,
    specs: List<ColSpec>,
    groupBy: String,
    listing: JsonNode,
    groupColumnLabel: String? = null,
): List<RowEntry> {
    val entries = ArrayList<RowEntry>()
    val groups = listing.arr("groups")
    if (groupBy.isNotBlank() && groups.isNotEmpty()) {
        val labelColId = specs.firstOrNull()?.id
        val namedBy = groupColumnLabel?.trim()?.takeIf { it.isNotEmpty() && labelColId != groupBy }
        var lastKey: String? = null
        var started = false
        for (row in rows) {
            val key = row.path(groupBy).groupKeyString()
            if (!started || key != lastKey) {
                started = true
                lastKey = key
                val summary = groups.firstOrNull { it.path("value").groupKeyString() == key }
                val count = summary?.path("count")?.asLong()
                    ?: rows.count { it.path(groupBy).groupKeyString() == key }.toLong()
                val aggregates = summary?.path("aggregates")
                val cells = LinkedHashMap<String, String>()
                for (spec in specs) {
                    when {
                        spec.id == labelColId ->
                            cells[spec.id] = (namedBy?.let { "$it: " } ?: "") +
                                "${summary?.path("value")?.asText(key) ?: key} ($count)"
                        spec.aggregate.isNotBlank() && aggregates != null &&
                            aggregates.path(spec.id).isNumber ->
                            cells[spec.id] = formatAggregate(aggregates.path(spec.id).asDouble(), spec)
                    }
                }
                entries.add(SyntheticRow(cells))
            }
            entries.add(DataRow(row))
        }
    } else {
        rows.forEach { entries.add(DataRow(it)) }
    }
    // Totals footer: whole-filtered-set aggregates pinned as the last row of the table.
    val aggregates = listing.path("aggregates")
    if (aggregates.isObject && specs.any { it.aggregate.isNotBlank() }) {
        val cells = LinkedHashMap<String, String>()
        for (spec in specs) {
            if (spec.aggregate.isNotBlank() && aggregates.path(spec.id).isNumber) {
                cells[spec.id] = formatAggregate(aggregates.path(spec.id).asDouble(), spec)
            }
        }
        specs.firstOrNull()?.let { first ->
            if (cells[first.id] == null) {
                val totalRows = listing.path("page").path("totalElements")
                cells[first.id] = if (groupBy.isNotBlank() && first.id == groupBy && totalRows.isNumber) {
                    "Total (${totalRows.asLong()})"
                } else {
                    "Total"
                }
            }
        }
        entries.add(SyntheticRow(cells))
    }
    return entries
}

/** Bold text on a tinted band — group headers and the totals footer. */
private class SyntheticRowRenderer : DefaultTableCellRenderer() {
    init { htmlDisabled() }
    override fun getTableCellRendererComponent(
        table: JTable, value: Any?, isSelected: Boolean, hasFocus: Boolean, row: Int, column: Int,
    ): Component {
        val c = super.getTableCellRendererComponent(table, value, false, false, row, column) as JLabel
        c.font = c.font.deriveFont(Font.BOLD)
        c.background = com.intellij.ui.JBColor(Color(0xED, 0xF3, 0xFC), Color(0x2D, 0x33, 0x3B))
        c.foreground = table.foreground
        c.isOpaque = true
        return c
    }
}

private fun extractRows(node: JsonNode): List<JsonNode> {
    val content = node.path("content")
    return when {
        content.isArray -> content.toList()
        node.isArray -> node.toList()
        else -> emptyList()
    }
}

// ── cell renderers ─────────────────────────────────────────────────────────────────────

/**
 * Link-styled cell (an identifier column with an `actionId`); the row double-click opens it. A row the
 * offline session marked (`_mateuNotSynced`: a record changed on this computer and not yet accepted by
 * the server) says so after the link — "Not synced", as on the web and the phone.
 */
private class LinkCellRenderer(private val fixedText: String, private val notSynced: String = "Not synced") : DefaultTableCellRenderer() {
    init { htmlDisabled() }
    override fun getTableCellRendererComponent(
        table: JTable, value: Any?, isSelected: Boolean, hasFocus: Boolean, row: Int, column: Int,
    ): Component {
        val node = value as? JsonNode
        val cellText = fixedText.ifBlank { node.displayString() }
        val marked = notSyncedMark(table, row)
        val c = super.getTableCellRendererComponent(table, if (marked) NotSyncedMark.text(cellText, notSynced) else cellText, isSelected, hasFocus, row, column) as JLabel
        if (!isSelected) c.foreground = JBUI.CurrentTheme.Link.Foreground.ENABLED
        c.toolTipText = plainTip(if (marked) notSynced else null)
        return c
    }

    private fun notSyncedMark(table: JTable, row: Int): Boolean {
        val model = table.model as? CrudTableModel ?: return false
        val index = runCatching { table.convertRowIndexToModel(row) }.getOrDefault(row)
        return NotSyncedMark.isMarked(model.rowAt(index))
    }
}

/** The "Not synced" mark of a listing row (pure: [isMarked] / [text], tested). */
internal object NotSyncedMark {
    fun isMarked(row: JsonNode?): Boolean = row?.path("_mateuNotSynced")?.let { !it.isMissingNode && !it.isNull && it.asText("").isNotBlank() } == true
    fun text(cellText: String, mark: String): String = "$cellText  · $mark"
}

/** Status column: renders the `{type,message,value}` object — or a plain word, toned by the
 *  column's declared `tones` first, then by the word's usual meaning — as a coloured badge. */
private class StatusCellRenderer(
    private val tones: Map<String, String> = emptyMap(),
    private val valueLabels: Map<String, String> = emptyMap(),
    /** The tone the column's rules give the row on screen at a view row (toneWhen), else null. */
    private val ruledTone: (Int) -> String? = { null },
) : TableCellRenderer {
    override fun getTableCellRendererComponent(
        table: JTable, value: Any?, isSelected: Boolean, hasFocus: Boolean, row: Int, column: Int,
    ): Component {
        // D-17: the chip sits in the MIDDLE of the row (a FlowLayout hung it from the top) and
        // starts where the column's other cells start
        val wrapper = JPanel(java.awt.GridBagLayout())
        wrapper.background = if (isSelected) table.selectionBackground else table.background
        val node = value as? JsonNode
        if (node != null && !node.isNull && !node.isMissingNode) {
            // the badge reads as the value's label; its tone is picked by the RAW value
            val text = StatusTones.cellText(node, valueLabels)
            val type = StatusTones.typeOfTone(runCatching { ruledTone(row) }.getOrNull()) ?: StatusTones.statusType(node, tones)
            if (text.isNotBlank()) wrapper.add(statusBadge(text, type), java.awt.GridBagConstraints().apply {
                anchor = java.awt.GridBagConstraints.WEST
                weightx = 1.0
                insets = JBUI.insets(0, 4)
            })
        }
        return wrapper
    }
}

/**
 * A listing status cell: a solid chip whose text reaches AA on its fill (IJ-02). Rounded like the
 * platform's tags (a square fill read as a selected cell, D-17).
 */
internal fun statusBadge(text: String, type: String): JComponent {
    val (bg, fg) = ToneColors.solid(ToneColors.toneOf(type))
    val badge = RoundedChip(text)
    badge.foreground = fg
    badge.background = bg
    badge.border = JBUI.Borders.empty(1, 8)
    return badge
}

/** A label painted on a pill-shaped fill (the IntelliJ "tag" look). */
internal class RoundedChip(text: String) : JLabel(plain(text)) {
    init { isOpaque = false }

    override fun paintComponent(g: java.awt.Graphics) {
        val g2 = g.create() as java.awt.Graphics2D
        try {
            g2.setRenderingHint(java.awt.RenderingHints.KEY_ANTIALIASING, java.awt.RenderingHints.VALUE_ANTIALIAS_ON)
            g2.color = background
            val arc = JBUI.scale(8)
            g2.fillRoundRect(0, 0, width, height, arc, arc)
        } finally {
            g2.dispose()
        }
        super.paintComponent(g)
    }
}

/** The row-action nodes of an action-group/menu/action field (feeds the row context menu). */
private fun collectActions(fieldNode: JsonNode?, dataType: String): List<JsonNode> {
    if (fieldNode == null || fieldNode.isNull || fieldNode.isMissingNode) return emptyList()
    return if (dataType == "action") {
        if (fieldNode.has("methodNameInCrud")) listOf(fieldNode) else emptyList()
    } else {
        fieldNode.path("actions").let { if (it.isArray) it.toList() else emptyList() }
    }
}

/**
 * JTable model backed by a live list of row [JsonNode]s. STATUS/LINK cells return the row's field
 * node (their renderers inspect its shape); bool cells return Boolean (checkbox rendering/editor);
 * the rest return display strings. `editable` columns (an @InlineEditing crud) edit in place: a
 * committed change rebuilds the row map, updates the local node and invokes [onRowEdited] —
 * no-op commits are skipped (a checkbox editor fires on initialization).
 */
private class CrudTableModel(
    private val specs: List<ColSpec>,
    private val onRowEdited: (Map<String, Any?>) -> Unit = {},
) : AbstractTableModel() {
    private val entries = ArrayList<RowEntry>()
    private val mapper = com.fasterxml.jackson.databind.ObjectMapper()

    fun setEntries(newEntries: List<RowEntry>) {
        entries.clear()
        entries.addAll(newEntries)
        fireTableDataChanged()
    }

    /** The wire row node at [index] — null for synthetic (group header / totals) rows, so every
     *  caller (row click, context menu, selection) naturally skips them. */
    fun rowAt(index: Int): JsonNode? = (entries.getOrNull(index) as? DataRow)?.node

    fun isSynthetic(index: Int): Boolean = entries.getOrNull(index) is SyntheticRow

    /** Whether the wire value of a plain TEXT cell is a JSON number — the server may type a numeric
     *  column as "string" (e.g. a double price), so the VALUE decides its alignment (IJ-07). */
    fun isNumberAt(index: Int, column: Int): Boolean {
        val spec = specs.getOrNull(column) ?: return false
        if (spec.kind != ColKind.TEXT || spec.editable) return false
        return rowAt(index)?.path(spec.id)?.isNumber == true
    }

    override fun getRowCount(): Int = entries.size
    override fun getColumnCount(): Int = specs.size
    override fun getColumnName(column: Int): String = specs.getOrNull(column)?.label ?: ""
    override fun isCellEditable(rowIndex: Int, columnIndex: Int): Boolean =
        entries.getOrNull(rowIndex) is DataRow && specs.getOrNull(columnIndex)?.editable == true

    override fun getColumnClass(columnIndex: Int): Class<*> {
        val spec = specs.getOrNull(columnIndex) ?: return Any::class.java
        return when {
            spec.kind == ColKind.STATUS || spec.kind == ColKind.LINK || spec.kind == ColKind.BAR -> JsonNode::class.java
            spec.dataType == "bool" || spec.editorType == "boolean" -> java.lang.Boolean::class.java
            else -> String::class.java
        }
    }

    override fun getValueAt(rowIndex: Int, columnIndex: Int): Any? {
        val spec = specs[columnIndex]
        val entry = entries.getOrNull(rowIndex) ?: return null
        if (entry is SyntheticRow) return entry.cells[spec.id] ?: ""
        val row = (entry as DataRow).node
        val node = row.path(spec.id)
        return when {
            spec.kind == ColKind.STATUS || spec.kind == ColKind.LINK || spec.kind == ColKind.BAR -> node
            spec.dataType == "bool" || spec.editorType == "boolean" -> node.asBoolean(false)
            // an Amount (a money column) reads in its own locale and currency — it showed blank
            !spec.editable && (spec.dataType == "money" || spec.stereotype == "money") && MoneyValues.isAmount(node) ->
                MoneyValues.text(node)
            // an editable cell edits the RAW value; a read-only one shows its label
            spec.editable -> node.displayString()
            // a @Lookup column draws the row's label (labelPath), the id stays the value (3.4)
            spec.labelPath.isNotBlank() && row.path(spec.labelPath).let { it.isTextual && it.asText().isNotEmpty() } ->
                row.path(spec.labelPath).asText()
            // a date reads in the user's locale, not as ISO (D-15)
            else -> DateValues.cellText(StatusTones.cellText(node, spec.valueLabels), spec.dataType)
        }
    }

    override fun setValueAt(aValue: Any?, rowIndex: Int, columnIndex: Int) {
        val spec = specs.getOrNull(columnIndex) ?: return
        if (!spec.editable) return
        val row = rowAt(rowIndex) ?: return
        val newValue: Any? = when (spec.editorType) {
            "boolean" -> aValue as? Boolean ?: false
            "integer" -> (aValue?.toString() ?: "").toLongOrNull() ?: return
            "number" -> (aValue?.toString() ?: "").replace(',', '.').toDoubleOrNull() ?: return
            else -> aValue?.toString() ?: ""
        }
        val oldNode = row.path(spec.id)
        val oldValue: Any? = when {
            oldNode.isMissingNode || oldNode.isNull -> null
            oldNode.isBoolean -> oldNode.asBoolean()
            oldNode.isIntegralNumber -> oldNode.asLong()
            oldNode.isNumber -> oldNode.asDouble()
            else -> oldNode.asText()
        }
        if (newValue == oldValue) return
        @Suppress("UNCHECKED_CAST")
        val updated = LinkedHashMap(mapper.convertValue(row, Map::class.java) as Map<String, Any?>)
        updated[spec.id] = newValue
        entries[rowIndex] = DataRow(mapper.valueToTree(updated))
        fireTableCellUpdated(rowIndex, columnIndex)
        onRowEdited(updated)
    }
}


/** GridLayout.tree — rows (and their nested `children`) as a JTree; double-click dispatches the
 *  first LINK/select action with the clicked row, which is how tree lookup selectors resolve. */
private fun renderTreeCrud(r: ComponentRenderer, component: JsonNode, metadata: JsonNode, state: JsonNode, data: JsonNode): JComponent {
    val ctx = r.ctx
    // the list slot of a Collection Detail page: its rows open the record in place, beside it
    val inCollectionList = r.inCollectionList
    val panel = JPanel(BorderLayout(0, JBUI.scale(8)))
    panel.border = JBUI.Borders.empty(16)
    val title = metadata.text("title")
    if (title.isNotBlank()) {
        val l = JBLabel(plain(title))
        l.font = l.font.deriveFont(Font.BOLD, PageChrome.fontSize(18f))
        panel.add(l, BorderLayout.NORTH)
    } else if (metadata.text("subtitle").isNotBlank()) {
        // a collection-detail page's counter ("9 items")
        panel.add(JBLabel(plain(metadata.text("subtitle"))).apply { foreground = ToneColors.secondaryText() }, BorderLayout.NORTH)
    }
    val firstColumn = metadata.leafColumns().firstNotNullOfOrNull { col ->
        val cm = col.path("metadata")
        val id = cm.text("id", col.text("id"))
        if (id.isBlank() || id.startsWith("_") || cm.text("dataType") in setOf("actionGroup", "menu", "action")) null else id
    } ?: "name"
    val linkActionId = metadata.leafColumns().firstNotNullOfOrNull { col ->
        col.path("metadata").text("actionId").ifBlank { null }
    } ?: "select"

    val root = javax.swing.tree.DefaultMutableTreeNode("root")
    val treeModel = javax.swing.tree.DefaultTreeModel(root)
    val tree = javax.swing.JTree(treeModel)
    tree.isRootVisible = false
    // the other columns follow the name, muted ("Paintings · Department · Works 12 · On view 3")
    val otherColumns = metadata.leafColumns().mapNotNull { col ->
        val cm = col.path("metadata")
        val id = cm.text("id", col.text("id"))
        if (id.isBlank() || id == firstColumn || id.startsWith("_") || cm.text("dataType") in setOf("actionGroup", "menu", "action")) null
        else id to cm.text("label", col.text("label"))
    }
    tree.setCellRenderer { _, value, _, _, _, _, _ ->
        val row = (value as? javax.swing.tree.DefaultMutableTreeNode)?.userObject as? JsonNode
        val name = row?.path(firstColumn)?.displayString() ?: ""
        val rest = otherColumns.mapNotNull { (id, label) ->
            val v = row?.path(id)?.takeIf { !it.isMissingNode && !it.isNull }?.displayString()?.takeIf { it.isNotBlank() }
            v?.let { if (label.isBlank()) it else "$label $it" }
        }
        JPanel(FlowLayout(FlowLayout.LEFT, JBUI.scale(6), 0)).apply {
            isOpaque = false
            border = JBUI.Borders.empty(2, 4)
            add(JBLabel(plain(name)))
            if (rest.isNotEmpty()) add(JBLabel(plain("· " + rest.joinToString(" · "))).apply { foreground = ToneColors.secondaryText() })
        }
    }
    fun fill(parent: javax.swing.tree.DefaultMutableTreeNode, rows: List<JsonNode>) {
        for (row in rows) {
            val node = javax.swing.tree.DefaultMutableTreeNode(row)
            parent.add(node)
            val children = row.path("children")
            if (children.isArray) fill(node, children.toList())
        }
    }
    // the selected node (a collection-detail page's `_selectedId`, else the row whose route is on
    // screen) is the tree's selection, revealed and scrolled to
    val rowRoute = metadata.text("rowRoute")
    val selectedId = state.path("_selectedId").takeIf { it.isValueNode && !it.isNull }?.asText()
        ?: ctx.currentComponentState["_selectedId"]?.toString()
    fun selectCurrent(rows: List<JsonNode>) {
        val path = DatasetTree.pathTo(rows) { DatasetTree.isSelected(it, selectedId, rowRoute, ctx.currentRoute) }
        if (path.isEmpty()) return
        var node: javax.swing.tree.DefaultMutableTreeNode = root
        val nodes = mutableListOf<Any>(root)
        for (row in path) {
            node = node.children().toList().map { it as javax.swing.tree.DefaultMutableTreeNode }.firstOrNull { it.userObject === row } ?: return
            nodes += node
        }
        val treePath = javax.swing.tree.TreePath(nodes.toTypedArray())
        tree.selectionPath = treePath
        tree.scrollPathToVisible(treePath)
    }
    fun publish(rows: List<JsonNode>) {
        root.removeAllChildren()
        fill(root, rows)
        treeModel.reload()
        for (i in 0 until tree.rowCount) tree.expandRow(i)
        selectCurrent(rows)
    }
    val listingId = component.text("id").ifBlank { "crud" }
    val rowsOf = { d: JsonNode -> DatasetTree.rowsOf(DatasetTree.ownListing(d, listingId)) }
    publish(rowsOf(data))
    ctx.registerDataHandler(listingId) { d -> javax.swing.SwingUtilities.invokeLater { publish(rowsOf(d)) } }
    ctx.registerDataHandler("crud") { d -> javax.swing.SwingUtilities.invokeLater { publish(rowsOf(d)) } }
    // A tree over a REST source (`rowsSource`, YAML listings): nobody runs a server search for it, so
    // it fetches its rows itself — the whole items, `children` included (the table's REST path keeps
    // the column fields only, which would drop the hierarchy).
    val rowsSource = metadata.path("rowsSource")
    if (rowsSource.isObject) {
        val resolved = ctx.session.sources.resolveRestSource(rowsSource)
        val exprCtx = mapOf<String, Any?>("state" to ctx.currentComponentState, "appState" to ctx.appState, "route" to ctx.routeScope)
        val crudId = component.text("id", "crud")
        ctx.session.executor.submit {
            try {
                val json = if (ctx.session.sources.viaProxy(rowsSource)) ctx.fetchViaProxy("rows", crudId)
                           else RestFetch.fetch(ctx.apiClient, rowsSource, exprCtx, ctx.session.sources)
                val arr = RestFetch.valueAtPath(json, resolved.text("itemsPath"))
                val rows = if (arr != null && arr.isArray) arr.toList() else emptyList()
                javax.swing.SwingUtilities.invokeLater { publish(rows) }
            } catch (t: Throwable) {
                println("[Mateu] tree rows fetch failed: ${t.message}")
            }
        }
    }

    // A NAVIGABLE tree (a rowRoute, or a `view` column) opens a node like the table opens a row
    // (RowOpen, U1): one click on the node — not on its expand handle — or Enter on it. Any other
    // tree (a selector's lookup tree) keeps the double click that runs its first link action.
    val treeOpen = RowOpen.openOf(
        metadata.text("rowRoute"),
        metadata.leafColumns().map { RowOpen.Column(actionId = it.path("metadata").text("actionId")) },
    )
    val openNode: (JsonNode) -> Unit = { row ->
        when (val target = RowOpen.targetOf(treeOpen, row, RowOpen.Scope(data = data, route = ctx.routeScope), ctx.currentRoute)) {
            is RowOpen.Target.Route -> if (inCollectionList) ctx.navigateInPlace(target.route) else ctx.openRoute(target.route)
            is RowOpen.Target.Url -> SafeHtml.browse(target.url)
            // a node's view carries the row, not its subtree (the server reads its id)
            is RowOpen.Target.Action -> ctx.runAction(target.actionId, rowAsParams(ctx, (row.deepCopy<JsonNode>() as? com.fasterxml.jackson.databind.node.ObjectNode)?.apply { remove("children") } ?: row))
            null -> Unit
        }
    }
    tree.addMouseListener(object : MouseAdapter() {
        override fun mouseClicked(e: MouseEvent) {
            if (treeOpen != null) {
                if (e.clickCount != 1 || e.isControlDown || e.isShiftDown || e.isMetaDown) return
                // only a click ON the node: the expand handle has no path at that point
                val path = tree.getPathForLocation(e.x, e.y) ?: return
                val row = (path.lastPathComponent as? javax.swing.tree.DefaultMutableTreeNode)?.userObject as? JsonNode ?: return
                // a group node that does not open (`viewable: false`) unfolds on a click instead
                if (RowOpen.targetOf(treeOpen, row) == null) {
                    if (tree.isExpanded(path)) tree.collapsePath(path) else tree.expandPath(path)
                    return
                }
                openNode(row)
                return
            }
            if (e.clickCount < 2) return
            val node = tree.lastSelectedPathComponent as? javax.swing.tree.DefaultMutableTreeNode ?: return
            val row = node.userObject as? JsonNode ?: return
            ctx.runAction("action-on-row-$linkActionId", mapOf("_clickedRow" to row))
        }
    })
    tree.addKeyListener(object : java.awt.event.KeyAdapter() {
        override fun keyPressed(e: java.awt.event.KeyEvent) {
            if (treeOpen == null || e.keyCode != java.awt.event.KeyEvent.VK_ENTER) return
            val row = (tree.lastSelectedPathComponent as? javax.swing.tree.DefaultMutableTreeNode)?.userObject as? JsonNode ?: return
            e.consume()
            openNode(row)
        }
    })
    panel.add(javax.swing.JScrollPane(tree), BorderLayout.CENTER)
    return panel
}

/**
 * A listing cell whose value is an image url / data URI (`stereotype: image`): a thumbnail [THUMB]
 * px tall, loaded off the EDT once per url and kept in a small shared cache; the table repaints
 * when it arrives. Until then — or when Swing cannot decode it (an SVG, a broken url) — a muted 🖼.
 */
internal class ImageCellRenderer(private val baseUrl: String?) : DefaultTableCellRenderer() {

    override fun getTableCellRendererComponent(
        table: javax.swing.JTable, value: Any?, isSelected: Boolean, hasFocus: Boolean, row: Int, column: Int,
    ): java.awt.Component {
        val c = super.getTableCellRendererComponent(table, "", isSelected, hasFocus, row, column) as javax.swing.JLabel
        c.horizontalAlignment = javax.swing.SwingConstants.CENTER
        val src = (value as? JsonNode)?.let { if (it.isValueNode) it.asText() else null } ?: value?.toString().orEmpty()
        c.icon = null
        c.toolTipText = null
        if (src.isBlank()) return c
        val cached = CACHE[src]
        when {
            cached is javax.swing.Icon -> c.icon = cached
            cached == FAILED -> c.text = "🖼"
            else -> {
                c.text = "…"
                if (CACHE.putIfAbsent(src, LOADING) == null) load(src, table)
            }
        }
        return c
    }

    private fun load(src: String, table: javax.swing.JTable) = LOADER.execute {
        // A remote image is read with timeouts and retried once: ImageIO.read(URL) waits forever, so
        // a stalled connection to a slow image server (IIIF renders on demand, 5–8 s) left the cell
        // at "…" for good. Six downloads at a time.
        val img = runCatching {
            if (src.startsWith("data:")) {
                val b64 = src.substringAfter("base64,", "")
                if (b64.isBlank()) null else javax.imageio.ImageIO.read(java.util.Base64.getDecoder().decode(b64).inputStream())
            } else {
                resolveImageUrl(src, baseUrl)?.let { url ->
                    (1..2).firstNotNullOfOrNull { runCatching { readRemote(url) }.getOrNull() }
                }
            }
        }.getOrNull()
        val icon: Any = if (img == null || img.width <= 0 || img.height <= 0) FAILED else {
            val h = JBUI.scale(THUMB)
            val w = (img.width.toDouble() * h / img.height).toInt().coerceIn(1, h * 2)
            javax.swing.ImageIcon(img.getScaledInstance(w, h, java.awt.Image.SCALE_SMOOTH))
        }
        javax.swing.SwingUtilities.invokeLater {
            CACHE[src] = icon
            table.repaint()
        }
    }

    // the one guarded way to read an image from a url: http(s) only, timeouts, a size cap
    private fun readRemote(url: String): java.awt.image.BufferedImage? =
        SvgImages.fetchBytes(url)?.let { decodeImage(it) }

    companion object {
        const val THUMB = 40
        private val LOADER = java.util.concurrent.Executors.newFixedThreadPool(6) { r ->
            Thread(r, "mateu-thumbnails").apply { isDaemon = true }
        }
        private val LOADING = Any()
        private val FAILED = Any()
        /** Shared by every listing; bounded so a long browse does not keep every thumbnail. */
        private val CACHE: MutableMap<String, Any> = java.util.Collections.synchronizedMap(
            object : java.util.LinkedHashMap<String, Any>(64, 0.75f, true) {
                override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Any>?) = size > 300
            },
        )
    }
}

/**
 * The results of a listing: as tall as its rows (header + one row per entry, at least one). A
 * listing that is the whole tab fills it anyway (BorderLayout centre); one stacked in a page with
 * other blocks (Loans beside its workflow, a record's Documents, the hero search) used to report
 * JTable's arbitrary viewport size — frozen by [addStacked] while still empty, so the table showed
 * a strip of its header or three rows and cut the rest.
 */
internal class RowsScrollPane(private val table: javax.swing.JTable) : ContentHeightScrollPane(table) {
    override fun getPreferredSize(): java.awt.Dimension {
        val p = super.getPreferredSize()
        val header = table.tableHeader?.preferredSize?.height ?: 0
        // rows may differ in height (a row's @Line extra lines make it taller)
        val rows = if (table.rowCount == 0) table.rowHeight else (0 until table.rowCount).sumOf { table.getRowHeight(it) }
        val i = insets
        val hsb = p.height - (viewport?.preferredSize?.height ?: 0) - (columnHeader?.preferredSize?.height ?: 0) - i.top - i.bottom
        return java.awt.Dimension(p.width, header + rows + i.top + i.bottom + hsb.coerceAtLeast(0))
    }
}
