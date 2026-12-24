package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.ui.components.ActionLink
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBScrollPane
import com.intellij.util.ui.JBUI
import io.mateu.ijp.api.bool
import io.mateu.ijp.api.text
import io.mateu.ijp.state.AppContext
import io.mateu.ijp.state.AppSession
import java.awt.Font
import javax.swing.JComponent
import javax.swing.JPanel
import javax.swing.JSeparator

/**
 * App shell in the plugin: the main "Mateu" tool window is a **navigator** — the recursive menu read
 * from `metadata.menu`. Each leaf opens its view through [AppSession.openViewHandler], which (in the
 * plugin) spawns an independent, dockable tool window per view (see `MateuViewManager`).
 */
fun renderApp(r: ComponentRenderer, component: JsonNode, metadata: JsonNode): JComponent {
    val session = r.ctx.session
    // Through the CONTEXT: the navigator's App title reaches the tool window (session fallback),
    // while a crud MEDIATOR's App title stays within its view (its tab title), not the navigator's.
    r.ctx.setWindowTitle(metadata.text("title", "Mateu App"))
    // an app shell EMBEDDED in a page: its screens open in the box, beside its navigator
    val embedded = if (r.ctx.embedsApps && metadata.text("variant") != "MEDIATOR") EmbeddedAppContent(r, metadata) else null
    if (r.ctx.appShell) {
        // Publish the app menu/title for the IDE hosts (toolbar widget, Search Everywhere actions)
        // and nudge the action system so they pick it up.
        session.appMenu = metadata.path("menu")
        session.appMetadata = metadata
        session.appTitle = metadata.text("title")
        session.contextSelectors = metadata.path("contextSelectors").takeIf { it.isArray && !it.isEmpty }
        // the signed-in user (AppDto.user, display only): the user menu at the top of the navigator
        session.appUser = UserMenu.of(metadata)
        // @HomeRoute coordinates: the standalone landing opens this route (like the web shells)
        session.homeRoute = metadata.text("homeRoute").ifBlank { null }
        session.homeConsumedRoute = metadata.text("homeConsumedRoute")
        session.homeServerSideType = metadata.text("homeServerSideType")
        // absolute when the server mounted a REMOTE screen as the home (a fresh deep link to it)
        session.homeBaseUrl = metadata.text("homeBaseUrl").ifBlank { null }
        // the remotes the app's backend names — its menu's federated entries and a remote home —
        // may carry the user's credentials; nothing else does (a navigation never declares, B1)
        declareRemotes(session, menuRemotes(session.appMenu) + listOfNotNull(session.homeBaseUrl))
        // The shell's flows (App.actions) + where they navigate from: a menu leaf naming one runs it.
        session.appActions = metadata.path("actions").takeIf { it.isArray }
        // The app's ACTION catalogue: an id the shell (or a view) does not declare resolves here.
        session.actionCatalogue = metadata.path("actionCatalogue").takeIf { it.isArray }
        // the app's locale (AppDto.locale) writes its amounts of money (MoneyValues)
        if (metadata.path("locale").isTextual) MoneyValues.setAppLocale(metadata.path("locale").asText())
        // @App(defaultColorScheme): REPORTED only — the IDE theme is the user's choice (ColorSchemeChoice)
        runCatching {
            ColorSchemeChoice.report(metadata.text("serverSideType").ifBlank { metadata.text("title", "app") },
                metadata.path("defaultColorScheme").takeIf { it.isTextual }?.asText(), !com.intellij.ui.JBColor.isBright())
        }
        // App-wide density (AppDto.density / densityToggle): the user's stored choice when the app
        // offers the switch, else the app's (Density, the density corpus)
        session.appDensity = metadata.path("density").takeIf { it.isTextual }?.asText()
        session.densityToggle = metadata.bool("densityToggle")
        session.density = Density.applied(session.appDensity, session.densityToggle)
        session.appRootRoute = metadata.text("rootRoute")
        session.appServerSideType = metadata.text("serverSideType").ifBlank { null }
        // Keyboard access keys: views assign Alt+letter mnemonics to their buttons and tabs.
        session.accessKeys = metadata.bool("accessKeys")
        // @App(osNotifications = true): an inbox entry / a background task's end also reaches the OS
        session.osNotifications = metadata.bool("osNotifications")
        // the app (re)loaded: tasks still running for this IDE session are picked up again
        session.reattachTasks()
        // E2 patterns: app-wide shortcuts, live header values (+ the event stream), idle warning.
        session.appShortcuts = io.mateu.ijp.state.AppShortcuts.of(metadata)
        session.seedHeaderValues(io.mateu.ijp.state.HeaderValues.of(metadata))
        session.syncLiveUpdates(metadata.bool("liveUpdates"))
        // record presence (@App(presence)): who else has the record on screen open
        session.syncPresence(metadata.bool("presence"))
        session.syncSavedViews(metadata.bool("savedViewsOnServer"))
        // Live UI push (AppDto.agentPush): the agent channel opens and "Connect AI" shows.
        session.syncAgentPush(io.mateu.ijp.state.AgentPush.enabled(metadata))
        val idle = io.mateu.ijp.state.IdleClock.of(metadata)
        val watcher = session.idleWatcher
        when {
            idle == null -> { watcher?.close(); session.idleWatcher = null }
            watcher is IdleWatcher -> watcher.update(idle)
            else -> session.idleWatcher = IdleWatcher(session, idle)
        }
        session.onAppMenuChanged?.invoke()
        com.intellij.ide.ActivityTracker.getInstance().inc()
    }
    val sidebar = verticalPanel(4)
    // The signed-in user (avatar + name → a popup with the e-mail and Sign out), or the bare Sign out.
    if (r.ctx.appShell) {
        sidebar.addStacked(userMenuRow(session, session.appUser), 2)
    }
    // `densityToggle`: the "Compact view" switch, stored in the IDE's settings (Density.PREF_KEY)
    if (r.ctx.appShell && session.densityToggle) {
        sidebar.addStacked(compactViewToggle(session), 2)
    }
    // Live header values ("Business date: 12 Oct") at the very top, repainted when they change.
    if (r.ctx.appShell && session.headerValues.isNotEmpty()) {
        sidebar.addStacked(headerValuesPanel(session), 2)
    }
    // App shortcuts: quick launch by code, the shortcuts list, and the keys bound on the navigator.
    if (r.ctx.appShell && session.appShortcuts.isNotEmpty()) {
        sidebar.addStacked(quickLaunchField(session), 0)
        val listLink = ActionLink("Keyboard shortcuts…") { showShortcutsDialog(session, sidebar) }
        listLink.border = JBUI.Borders.empty(0, 8, 4, 8)
        sidebar.addStacked(listLink, 2)
        r.ctx.bindAppShortcuts()
    }
    // ⌘K global search (App.globalSearchEnabled): a search field at the very top of the navigator
    // mixing menu-entry matches with the app-level _globalsearch entity hits.
    if (metadata.bool("globalSearchEnabled")) {
        sidebar.addStacked(globalSearch(r.ctx, metadata), 2)
    }
    // Notification inbox bell (App.notificationsEnabled), with its unread-count badge.
    if (metadata.bool("notificationsEnabled")) {
        sidebar.addStacked(notificationBell(r.ctx, metadata), 2)
    }
    // @AppContext selectors: one combo per selector at the top of the navigator; picking a value
    // fixes it in the appState sent with every request and reloads the app shell.
    // (In the desktop app they are on the main toolbar instead: MateuContextSelectors.)
    val selectors = metadata.path("contextSelectors")
    if (selectors.isArray && !selectors.isEmpty && !(r.ctx.appShell && session.contextSelectorsInToolbar)) {
        for (selector in selectors) {
            val fieldName = selector.text("fieldName")
            val row = javax.swing.JPanel(java.awt.BorderLayout(JBUI.scale(6), 0))
            row.isOpaque = false
            row.border = JBUI.Borders.empty(4, 8)
            val caption = JBLabel(plain(selector.text("label", fieldName)))
            row.add(caption, java.awt.BorderLayout.WEST)
            val current = session.appState[fieldName]?.let { if (it is JsonNode) it.asText() else it.toString() } ?: ""
            // many options: a searchable picker that also asks the server (_appcontext-search-<field>)
            val loaded = selector.path("options").map { o -> o.text("value") to o.text("label", o.text("value")) }
            if (AppContextSearch.searchable(loaded.size)) {
                val picker = appContextSearchPicker(
                    session, fieldName, selector.text("label", fieldName), loaded, current,
                    metadata.text("rootRoute", metadata.text("route")), metadata.text("serverSideType").ifBlank { null },
                ) { picked ->
                    if (picked.isBlank()) session.appState.remove(fieldName) else session.appState[fieldName] = picked
                    session.onAppContextChanged?.invoke()
                }
                caption.labelling(picker)
                row.add(picker, java.awt.BorderLayout.CENTER)
                sidebar.addStacked(row, 2)
                continue
            }
            val combo = com.intellij.openapi.ui.ComboBox<Pair<String, String>>()
            // The caption beside the combo was only visual: a screen reader announced an unnamed
            // combo (and, under Metal, an unnamed arrow button) for the active hotel/company.
            caption.labelling(combo)
            combo.renderer = javax.swing.DefaultListCellRenderer().let { base ->
                javax.swing.ListCellRenderer<Any> { list, value, index, isSelected, cellHasFocus ->
                    @Suppress("UNCHECKED_CAST")
                    val pair = value as? Pair<String, String>
                    base.getListCellRendererComponent(list, plain(pair?.second ?: "—"), index, isSelected, cellHasFocus)
                }
            }
            combo.addItem("" to "—")
            var selectedIndex = 0
            selector.path("options").forEachIndexed { i, opt ->
                val v = opt.text("value")
                combo.addItem(v to opt.text("label", v))
                if (v == current) selectedIndex = i + 1
            }
            combo.selectedIndex = selectedIndex
            combo.addActionListener {
                @Suppress("UNCHECKED_CAST")
                val picked = combo.selectedItem as? Pair<String, String> ?: return@addActionListener
                if (picked.first.isBlank()) session.appState.remove(fieldName) else session.appState[fieldName] = picked.first
                session.onAppContextChanged?.invoke()
            }
            row.add(combo, java.awt.BorderLayout.CENTER)
            sidebar.addStacked(row, 2)
        }
        sidebar.addStacked(JSeparator(), 4)
    }
    // App header actions (AppActionsSupplier → AppDto.contextActions, §B): buttons / menus at the
    // top of the navigator, app-level like the web's header — sections, submenus, reasons, confirm.
    appHeaderActions(r.ctx, metadata)?.let { actions ->
        sidebar.addStacked(actions, 2)
        sidebar.addStacked(JSeparator(), 4)
    }
    sidebar.addStacked(buildSidebar(session, metadata.path("menu"), embedded?.let { e -> { item: JsonNode -> e.open(item) } }), 0)
    // AI chat (App.sseUrl): the assistant opens in a modeless dialog from the navigator.
    val sseUrl = metadata.text("sseUrl")
    if (r.ctx.appShell) {
        session.appMcpUrl = metadata.text("mcpUrl").ifBlank { null }
        session.appUploadUrl = metadata.text("uploadUrl").ifBlank { null }
    }
    val assistantHost = if (r.ctx.appShell) session.onAssistant else null
    if (assistantHost != null) {
        // the desktop app: the chat lives in its own panel on the right (MateuAssistantToolWindow)
        assistantHost(sseUrl.takeIf { it.isNotBlank() }?.let {
            AppSession.Assistant(it, metadata.text("uploadUrl").ifBlank { null }, metadata.text("askLabel").ifBlank { "Assistant" })
        })
    } else if (sseUrl.isNotBlank()) {
        val askLabel = metadata.text("askLabel").ifBlank { "Assistant" }
        val chat = ActionLink(plain("💬 $askLabel")) {
            openChatDialog(session, sseUrl, metadata.text("uploadUrl").ifBlank { null }, askLabel)
        }
        chat.border = JBUI.Borders.empty(8)
        sidebar.addStacked(chat, 2)
    }
    // "Connect AI" (live UI push): pairs this window with an agent; also on the tool window's title bar.
    if (r.ctx.appShell && session.agentPush) {
        sidebar.addStacked(connectAiLink(session), 2)
    }
    if (embedded != null) return embedded.compose(sidebar)
    return JBScrollPane(sidebar)
}

/**
 * A whole app EMBEDDED in a page (a micro frontend or an app preview whose answer is an app shell):
 * on the web it is drawn as the app — its menu and its home screen in the box. In the IDE an app
 * shell is a NAVIGATOR whose entries open editor tabs, so an embedded one used to draw only its menu
 * tree (in a 20px scroll pane) and nothing of its screens. Here it is its menu on the left and its
 * content on the right: the home route first, and each menu entry opens IN the box.
 */
internal class EmbeddedAppContent(r: ComponentRenderer, private val metadata: JsonNode) {
    private val session = r.ctx.session
    private val content = AppContext(session)
    private val slot = content.newSlot()

    init {
        content.titleConsumer = {}
        content.silentErrors = true
        content.embeddedChrome = r.ctx.embeddedChrome
        content.contentPane = slot
        content.onIslandFailure = { reason -> showIslandFailure(slot, session.baseUrl, reason) }
        r.ctx.adoptIsland(content, slot)
        // a context selector picked inside the box reloads the box's screen, not the host page
        if (r.ctx.ownsSession) session.onAppContextChanged = { content.reload() }
    }

    /** A menu entry of the embedded app, opened in the box. */
    fun open(item: JsonNode) {
        content.navigate(item.text("route"), item.text("consumedRoute"), item.text("serverSideType").ifBlank { null }, item.text("actionId"))
    }

    /** The navigator ([sidebar]) left, the content right — the home route first. */
    fun compose(sidebar: JComponent): JComponent {
        val root = JPanel(java.awt.BorderLayout(JBUI.scale(12), 0)).apply { isOpaque = false }
        sidebar.border = JBUI.Borders.compound(
            JBUI.Borders.customLineRight(JBUI.CurrentTheme.CustomFrameDecorations.separatorForeground()),
            JBUI.Borders.emptyRight(8),
        )
        root.add(sidebar, java.awt.BorderLayout.WEST)
        root.add(slot, java.awt.BorderLayout.CENTER)
        val home = metadata.text("homeRoute")
        val homeSst = metadata.text("homeServerSideType")
        if (home.isNotBlank() || homeSst.isNotBlank()) {
            content.navigate(home, metadata.text("homeConsumedRoute"), homeSst.ifBlank { null }, "")
        }
        return root.accessibleName(metadata.text("title").ifBlank { "Embedded app" })
    }
}

private fun buildSidebar(session: AppSession, menu: JsonNode, open: ((JsonNode) -> Unit)? = null): JComponent {
    val panel = verticalPanel(4)
    panel.border = JBUI.Borders.empty(4, 0)
    // Consecutive plain entries form one TREE — the IDE's navigator idiom (IJ-13: they were a column
    // of hyperlinks, with no selected row, no keyboard navigation and no speed search); a
    // `display: cards` group keeps its cards between them.
    val pending = ArrayList<JsonNode>()
    fun flush() {
        if (pending.isNotEmpty()) panel.addStacked(MenuTree.build(pending.toList()) { open?.invoke(it) ?: openMenuEntry(session, it) }, 0)
        pending.clear()
    }
    if (menu.isArray) for (item in menu) {
        if (MenuCards.isCardsGroup(item)) {
            flush()
            addMenuCards(session, panel, item, 0)
        } else {
            pending.add(item)
        }
    }
    flush()
    return panel
}

/** Opens a menu leaf exactly like a click on its navigator link (a rule leaf RUNS its flow). */
private fun openMenuEntry(session: AppSession, item: JsonNode) = session.openMenuEntry(item)

/** Side of the square reserved for a card's icon/image, so a late image load never resizes the row. */
private const val CARD_ICON_SIZE = 32

/**
 * A `display: "cards"` group: its header as usual, then one bordered card per entry — icon/image
 * on the left, the bold title (a link when the entry is navigable) over the secondary description,
 * and, for an entry with submenus, its actions as a row of small links under the text.
 */
private fun addMenuCards(session: AppSession, panel: javax.swing.JPanel, group: JsonNode, depth: Int) {
    val groupLabel = group.text("label")
    if (groupLabel.isNotBlank()) {
        val header = JBLabel(plain(if (depth == 0) groupLabel.uppercase() else groupLabel))
        header.font = header.font.deriveFont(Font.BOLD)
        header.border = JBUI.Borders.empty(6, depth * 12, 2, 0)
        panel.addStacked(header, 2)
    }
    for (card in MenuCards.cardsOf(group, session.baseUrl)) {
        panel.addStacked(menuCard(session, card, depth), 4)
    }
}

private fun menuCard(session: AppSession, card: MenuCards.Card, depth: Int): JComponent {
    val box = javax.swing.JPanel(java.awt.BorderLayout(JBUI.scale(8), 0))
    box.isOpaque = false
    box.border = JBUI.Borders.compound(
        JBUI.Borders.emptyLeft(depth * 12),
        JBUI.Borders.compound(JBUI.Borders.customLine(com.intellij.ui.JBColor.border(), 1), JBUI.Borders.empty(8)),
    )

    menuCardVisual(card)?.let { box.add(it, java.awt.BorderLayout.WEST) }

    val text = verticalPanel(0)
    val title: JComponent = if (card.target != null) {
        ActionLink(plain(card.title)) { openMenuEntry(session, card.target) }
    } else {
        JBLabel(plain(card.title))
    }
    title.font = title.font.deriveFont(Font.BOLD)
    title.accessibleName(card.title).accessibleDescription(card.description)
    text.addStacked(title, 2)
    card.description?.let { description ->
        val secondary = JBLabel(plain(description))
        secondary.foreground = com.intellij.util.ui.UIUtil.getContextHelpForeground()
        secondary.font = JBUI.Fonts.smallFont()
        text.addStacked(secondary, 2)
    }
    if (card.actions.isNotEmpty()) {
        val actions = javax.swing.JPanel(java.awt.FlowLayout(java.awt.FlowLayout.LEFT, JBUI.scale(8), 0))
        actions.isOpaque = false
        for (action in card.actions) {
            val actionLabel = action.text("label")
            val link = ActionLink(plain(actionLabel)) { openMenuEntry(session, action) }
            link.font = JBUI.Fonts.smallFont()
            // the action label alone ("New", "List") is ambiguous out of the card's visual context
            link.accessibleName("${card.title}: $actionLabel")
            actions.add(link)
        }
        text.addStacked(actions, 0)
    }
    box.add(text, java.awt.BorderLayout.CENTER)

    // the whole card is clickable for a navigable entry (the title link stays the keyboard target)
    if (card.target != null) {
        box.cursor = java.awt.Cursor.getPredefinedCursor(java.awt.Cursor.HAND_CURSOR)
        box.addMouseListener(object : java.awt.event.MouseAdapter() {
            override fun mouseClicked(e: java.awt.event.MouseEvent) = openMenuEntry(session, card.target)
        })
    }
    box.accessibleName(card.title).accessibleDescription(card.description)
    return box
}

/** The card's image (loaded off the EDT, scaled into a fixed square) or icon; null for neither. */
private fun menuCardVisual(card: MenuCards.Card): JComponent? {
    val size = JBUI.scale(CARD_ICON_SIZE)
    val uri = card.imageUri
    if (uri != null) {
        val label = JBLabel()
        label.preferredSize = java.awt.Dimension(size, size)
        label.verticalAlignment = javax.swing.SwingConstants.TOP
        com.intellij.openapi.application.ApplicationManager.getApplication().executeOnPooledThread {
            // raster or SVG, a data URI or a url
            val img = SvgImages.load(uri) ?: return@executeOnPooledThread
            val scale = minOf(size.toDouble() / img.width, size.toDouble() / img.height)
            val icon = javax.swing.ImageIcon(img.getScaledInstance(
                (img.width * scale).toInt().coerceAtLeast(1), (img.height * scale).toInt().coerceAtLeast(1), java.awt.Image.SCALE_SMOOTH))
            javax.swing.SwingUtilities.invokeLater { label.icon = icon }
        }
        return label
    }
    val name = card.icon ?: return null
    val ideIcon = uxActionIcon(name)
    return when {
        ideIcon != null -> JBLabel(ideIcon).apply { verticalAlignment = javax.swing.SwingConstants.TOP }
        // a glyph (emoji) is shown as text; an unmapped design-system name (`vaadin:…`) is dropped
        !name.contains(':') -> JBLabel(plain(name)).apply {
            font = font.deriveFont(font.size2D * 1.5f)
            verticalAlignment = javax.swing.SwingConstants.TOP
        }
        else -> null
    }
}

/** The assistant in a modeless dialog (the navigator's "Assistant" link); the agent's close-requested closes it. */
private fun openChatDialog(session: AppSession, sseUrl: String, uploadUrl: String?, title: String) {
    val dialog = javax.swing.JDialog(null as java.awt.Frame?, title, false).also { io.mateu.ijp.ui.UiWindows.mark(it, session) }
    dialog.contentPane = buildChatPanel(session, sseUrl, uploadUrl, host = null) { dialog.dispose() }
    dialog.setSize(JBUI.scale(460), JBUI.scale(560))
    dialog.setLocationRelativeTo(null)
    dialog.isVisible = true
}


/** The "Compact view" switch of an app that offers it (`AppDto.densityToggle`). */
internal fun compactViewToggle(session: AppSession): JComponent {
    val label = ChromeLanguage.backOfficeTexts().compactView
    val box = com.intellij.ui.components.JBCheckBox(plain(label), session.compact)
    box.isOpaque = false
    box.border = JBUI.Borders.empty(0, 8, 2, 8)
    box.accessibleName(label)
    box.addActionListener {
        Density.store(box.isSelected)
        session.density = Density.applied(session.appDensity, session.densityToggle)
        (session.onDensityChanged ?: session.onAppContextChanged)?.invoke()
    }
    return box
}
