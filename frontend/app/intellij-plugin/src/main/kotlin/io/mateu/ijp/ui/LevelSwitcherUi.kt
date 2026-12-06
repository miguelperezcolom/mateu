package io.mateu.ijp.ui

import com.intellij.openapi.ui.popup.JBPopup
import com.intellij.openapi.ui.popup.JBPopupFactory
import com.intellij.openapi.ui.popup.JBPopupListener
import com.intellij.openapi.ui.popup.LightweightWindowEvent
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBList
import com.intellij.ui.components.JBScrollPane
import com.intellij.ui.components.JBTextField
import com.intellij.util.ui.JBUI
import com.intellij.util.ui.UIUtil
import io.mateu.ijp.state.AppContext
import java.awt.BorderLayout
import java.awt.Component
import java.awt.Font
import java.awt.event.KeyAdapter
import java.awt.event.KeyEvent
import java.awt.event.MouseAdapter
import java.awt.event.MouseEvent
import java.util.concurrent.Executor
import javax.accessibility.AccessibleContext
import javax.accessibility.AccessibleState
import javax.accessibility.AccessibleStateSet
import javax.swing.DefaultListModel
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JList
import javax.swing.JPanel
import javax.swing.ListCellRenderer
import javax.swing.ListSelectionModel
import javax.swing.SwingUtilities
import javax.swing.Timer
import javax.swing.event.DocumentEvent
import javax.swing.event.DocumentListener

/**
 * The breadcrumb's level switcher on the desktop (navigation in depth §7): a small ▾ button right
 * after a switchable crumb ([LevelSwitcher.switchableLevels]) opening a popup with a search box and
 * the records of that level — the server's siblings, the rows of the collection the record was
 * reached from ([CollectionMemory]) and the level's recent records ([LevelSwitcher.Recents]).
 *
 * Typing filters at once; when the collection's own search is still known
 * ([CollectionMemory.PageFetcher]) it is asked for page 0 with the text after a 300 ms pause, and
 * its answer becomes the siblings. Picking a record confirms unsaved changes, then goes to
 * [LevelSwitcher.switchTarget] like a breadcrumb click; a record from the remembered collection is
 * linked to it, so previous / next keeps working at that level.
 */
object LevelSwitcherUi {

    /** What one level's switcher offers. */
    class Source(
        val current: String,
        val declared: List<LevelSwitcher.Named>?,
        val remembered: List<LevelSwitcher.Option>,
        val recents: List<LevelSwitcher.Named>,
        /** The collection's own search for page 0 with a text, when the client still holds it. */
        val search: ((String) -> Sideways.FetchedPage?)?,
    ) {
        val searchable: Boolean get() = search != null

        fun entries(query: String?): List<LevelSwitcher.Entry> =
            LevelSwitcher.switcherEntries(current, declared, remembered, recents, query)

        fun hasChoices(): Boolean = LevelSwitcher.switcherHasChoices(entries(null), searchable)

        /** Whether [entry] is a record of the collection (not declared by the server, not a recent). */
        fun fromCollection(entry: LevelSwitcher.Entry): Boolean =
            !entry.recent && LevelSwitcher.switcherEntries(current, declared).none { it.route == entry.route }
    }

    /** The ▾ after the crumb of trail level [index] ([crumbText] names it); null when it has nothing to offer. */
    fun buttonFor(ctx: AppContext, levels: List<LevelSwitcher.Level>, index: Int, crumbText: String): JComponent? {
        val level = levels.getOrNull(index) ?: return null
        val memory = ctx.session.collections
        val collection = memory.collectionOf(level.route)
            ?: if (index == levels.size - 1) memory.forRecord(level.route)?.first else null
        val fetcher = collection?.fetcher
        val source = Source(
            current = level.route,
            declared = level.siblings,
            remembered = LevelSwitcher.siblingsOf(collection?.page, level.route),
            recents = ctx.session.levelRecents.of(LevelSwitcher.levelKeyOf(levels, index)),
            search = fetcher?.let { f -> { text: String -> f.fetch(0, text) } },
        )
        if (!source.hasChoices()) return null
        val texts = ChromeLanguage.switcherTexts(MoneyValues.uiLocale())
        val button = SwitchButton()
        button.accessibleName(texts.switchLevel(crumbText))
        button.toolTipText = plainTip(texts.switchLevel(crumbText))
        button.addActionListener {
            open(button, texts, source, ctx.session.executor) { entry ->
                if (entry.current || !ctx.confirmLeaveIfDirty()) return@open
                if (collection != null && source.fromCollection(entry)) memory.stepped(collection, entry.route)
                ctx.openRoute(LevelSwitcher.switchTarget(levels, index, entry.route))
            }
        }
        return button
    }

    private fun open(button: SwitchButton, texts: ChromeLanguage.SwitcherTexts, source: Source, executor: Executor, pick: (LevelSwitcher.Entry) -> Unit) {
        var popup: JBPopup? = null
        var picked: LevelSwitcher.Entry? = null
        val panel = SwitcherPanel(texts, source, executor) { entry ->
            picked = entry
            popup?.cancel()
        }
        popup = JBPopupFactory.getInstance()
            .createComponentPopupBuilder(panel, panel.searchField)
            .setRequestFocus(true)
            .setFocusable(true)
            .setCancelOnClickOutside(true)
            .setCancelKeyEnabled(true)
            .createPopup()
        popup.addListener(object : JBPopupListener {
            override fun onClosed(event: LightweightWindowEvent) {
                panel.dispose()
                button.expanded = false
                val chosen = picked
                if (chosen == null) button.requestFocusInWindow() // Esc / outside: back to the ▾
                else SwingUtilities.invokeLater { pick(chosen) }
            }
        })
        button.expanded = true
        popup.showUnderneathOf(button)
    }

    /** The ▾: a button announcing that it opens a list, and whether it is open. */
    internal class SwitchButton : JButton("▾") {
        var expanded: Boolean = false
            set(value) {
                if (field == value) return
                field = value
                getAccessibleContext().firePropertyChange(
                    AccessibleContext.ACCESSIBLE_STATE_PROPERTY,
                    if (value) AccessibleState.COLLAPSED else AccessibleState.EXPANDED,
                    if (value) AccessibleState.EXPANDED else AccessibleState.COLLAPSED,
                )
            }

        init {
            isBorderPainted = false
            isContentAreaFilled = false
            isFocusPainted = true
            margin = JBUI.emptyInsets()
            border = JBUI.Borders.empty(0, 2)
            foreground = ToneColors.secondaryText()
            putClientProperty("JButton.buttonType", "borderless")
        }

        override fun getAccessibleContext(): AccessibleContext {
            // the protected FIELD (a Kotlin subclass sees it, not the getter)
            if (accessibleContext == null) {
                accessibleContext = object : AccessibleJButton() {
                    override fun getAccessibleStateSet(): AccessibleStateSet = super.getAccessibleStateSet().also {
                        it.add(AccessibleState.EXPANDABLE)
                        it.add(if (expanded) AccessibleState.EXPANDED else AccessibleState.COLLAPSED)
                    }
                }
            }
            return accessibleContext
        }
    }

    /** The popup's content: the search box over the list of records. */
    internal class SwitcherPanel(
        private val texts: ChromeLanguage.SwitcherTexts,
        private val source: Source,
        private val executor: Executor,
        private val onPick: (LevelSwitcher.Entry) -> Unit,
    ) : JPanel(BorderLayout(0, JBUI.scale(4))) {

        val searchField = JBTextField()
        val model = DefaultListModel<LevelSwitcher.Entry>()
        val list = JBList(model)

        /** The collection's answer for [answeredFor] (its records ARE the siblings then). */
        private var answered: List<LevelSwitcher.Option>? = null
        private var answeredFor: String? = null
        private var searchSeq = 0
        private var disposed = false
        private val debounce = Timer(300) { askTheCollection() }.apply { isRepeats = false }

        init {
            border = JBUI.Borders.empty(6)
            preferredSize = JBUI.size(320, 300)
            searchField.emptyText.text = texts.findRecord
            searchField.accessibleName(texts.findRecord)
            list.selectionMode = ListSelectionModel.SINGLE_SELECTION
            list.emptyText.text = texts.noRecordMatches
            list.cellRenderer = Renderer()
            list.accessibleName(texts.findRecord)
            add(searchField, BorderLayout.NORTH)
            add(JBScrollPane(list), BorderLayout.CENTER)

            searchField.document.addDocumentListener(object : DocumentListener {
                override fun insertUpdate(e: DocumentEvent) = queryChanged()
                override fun removeUpdate(e: DocumentEvent) = queryChanged()
                override fun changedUpdate(e: DocumentEvent) = queryChanged()
            })
            searchField.addKeyListener(object : KeyAdapter() {
                override fun keyPressed(e: KeyEvent) {
                    when (e.keyCode) {
                        KeyEvent.VK_DOWN -> { move(1); e.consume() }
                        KeyEvent.VK_UP -> { move(-1); e.consume() }
                        KeyEvent.VK_ENTER -> { pickSelected(); e.consume() }
                    }
                }
            })
            list.addKeyListener(object : KeyAdapter() {
                override fun keyPressed(e: KeyEvent) {
                    if (e.keyCode == KeyEvent.VK_ENTER) { pickSelected(); e.consume() }
                }
            })
            list.addMouseListener(object : MouseAdapter() {
                override fun mouseReleased(e: MouseEvent) {
                    if (!SwingUtilities.isLeftMouseButton(e)) return
                    val at = list.locationToIndex(e.point)
                    if (at >= 0 && list.getCellBounds(at, at)?.contains(e.point) == true) {
                        list.selectedIndex = at
                        pickSelected()
                    }
                }
            })
            refresh()
        }

        val query: String get() = searchField.text.orEmpty()

        /** The entries shown for the text typed (and the collection's answer for it, when in). */
        fun entries(): List<LevelSwitcher.Entry> {
            val q = query
            val answer = answered
            return if (answer != null && answeredFor == q.trim()) {
                LevelSwitcher.searchedEntries(source.current, source.declared, answer, source.recents, q)
            } else {
                source.entries(q)
            }
        }

        fun refresh() {
            val keep = list.selectedValue?.route
            val entries = entries()
            model.clear()
            entries.forEach { model.addElement(it) }
            val at = entries.indexOfFirst { it.route == keep }.takeIf { it >= 0 }
                ?: entries.indexOfFirst { it.current }.takeIf { it >= 0 }
                ?: if (entries.isEmpty()) -1 else 0
            if (at >= 0) {
                list.selectedIndex = at
                list.ensureIndexIsVisible(at)
            } else list.clearSelection()
        }

        private fun queryChanged() {
            if (answeredFor != query.trim()) answered = null
            refresh()
            if (source.searchable) {
                if (query.isBlank()) debounce.stop() else debounce.restart()
            }
        }

        /** Asks the collection's own search for page 0 with the text typed (off the EDT). */
        internal fun askTheCollection() {
            val search = source.search ?: return
            val q = query.trim()
            if (q.isEmpty() || disposed) return
            val seq = ++searchSeq
            executor.execute {
                val fetched = runCatching { search(q) }
                SwingUtilities.invokeLater {
                    if (disposed || seq != searchSeq || query.trim() != q) return@invokeLater
                    val page = fetched.getOrNull()
                    if (page == null) {
                        // keep the local filter, silently
                        System.err.println("[Mateu] level switcher: the collection's search failed: ${fetched.exceptionOrNull()?.message ?: "no answer"}")
                        return@invokeLater
                    }
                    answered = LevelSwitcher.siblingsOf(page, source.current)
                    answeredFor = q
                    refresh()
                }
            }
        }

        private fun move(delta: Int) {
            if (model.isEmpty) return
            val at = ((list.selectedIndex.takeIf { it >= 0 } ?: if (delta > 0) -1 else model.size()) + delta)
                .coerceIn(0, model.size() - 1)
            list.selectedIndex = at
            list.ensureIndexIsVisible(at)
        }

        private fun pickSelected() {
            val entry = list.selectedValue ?: return
            onPick(entry)
        }

        fun dispose() {
            disposed = true
            debounce.stop()
        }

        /** A line: its text (the one on screen bold, with a ✓), the first recent one under "Recent". */
        private inner class Renderer : ListCellRenderer<LevelSwitcher.Entry> {
            override fun getListCellRendererComponent(
                list: JList<out LevelSwitcher.Entry>, value: LevelSwitcher.Entry, index: Int, selected: Boolean, focused: Boolean,
            ): Component {
                val firstRecent = value.recent && (index == 0 || !model.getElementAt(index - 1).recent)
                val line = JBLabel(plain((if (value.current) "✓ " else "    ") + value.text))
                line.border = JBUI.Borders.empty(2, 4)
                if (value.current) line.font = line.font.deriveFont(Font.BOLD)
                line.isOpaque = true
                line.background = if (selected) UIUtil.getListSelectionBackground(true) else UIUtil.getListBackground()
                line.foreground = if (selected) UIUtil.getListSelectionForeground(true) else UIUtil.getListForeground()
                val name = accessibleNameOf(value, firstRecent, texts)
                if (!firstRecent) return line.accessibleName(name)
                val box = JPanel(BorderLayout())
                box.isOpaque = false
                box.add(JBLabel(plain(texts.recentRecords)).apply {
                    foreground = ToneColors.secondaryText()
                    font = font.deriveFont(font.size2D * 0.85f)
                    border = JBUI.Borders.empty(6, 4, 2, 4)
                }, BorderLayout.NORTH)
                box.add(line, BorderLayout.CENTER)
                return box.accessibleName(name)
            }
        }
    }

    /**
     * What a screen reader says for a line: its text, after the "Recent" heading on the first recent
     * one. The record on screen is the list's initial selection (its aria-selected).
     */
    fun accessibleNameOf(entry: LevelSwitcher.Entry, firstRecent: Boolean, texts: ChromeLanguage.SwitcherTexts): String =
        if (firstRecent) "${texts.recentRecords}: ${entry.text}" else entry.text
}
