package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.openapi.ui.ComboBox
import com.intellij.openapi.ui.JBPopupMenu
import com.intellij.ui.components.JBCheckBoxMenuItem
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBTextField
import com.intellij.util.ui.JBUI
import io.mateu.ijp.api.arr
import io.mateu.ijp.api.text
import io.mateu.ijp.state.AppContext
import java.awt.Component
import java.awt.FlowLayout
import java.awt.GridLayout
import javax.swing.DefaultComboBoxModel
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JPanel

/**
 * The listing's filter panel — the desktop port of the web's smart search bar: a "Filters" toggle
 * next to the search field opens a panel with a type-specific widget per filter (text, Yes/No,
 * checkable multi-select, from–to for date/number ranges). Values are collected into the crud's
 * component state on every search ([collectInto] — range bounds as `<field>_from`/`_to`,
 * multi-select values as a list), exactly the wire shapes `FilterCriteriaBuilder` expects.
 */
class FilterBar(
    ctx: AppContext,
    filters: List<JsonNode>,
    /**
     * QUICK filters (`mainFilter`, [ListingControls]): the widgets drawn inline above the table, always
     * visible, followed by one [searchLabel] button that runs the search — no toggle, no Apply / Clear.
     */
    private val inline: Boolean = false,
    searchLabel: String = "Search",
    onApply: () -> Unit,
) {

    private val collectors = ArrayList<(MutableMap<String, Any?>) -> Unit>()
    private val clearers = ArrayList<() -> Unit>()
    private val appliers = ArrayList<(Map<String, Any?>) -> Unit>()
    private val activeCount: () -> Int
    /** The state keys this bar's filters write (a range's `_from` / `_to`), dropped before collecting. */
    private val ownKeys: List<String> = filters.filter { ListingControls.idOf(it).isNotBlank() }.flatMap(ListingControls::keysOf)

    val panel: JPanel = (if (inline) JPanel(FlushFlowLayout(JBUI.scale(JBGap))) else JPanel(GridLayout(0, 3, JBUI.scale(JBGap), JBUI.scale(4)))).apply {
        isOpaque = false
        border = JBUI.Borders.empty(4, 0)
        isVisible = inline
    }

    /** Also cleared by this bar's Clear (the panel's clear-all clears the quick filters too). */
    var alsoClear: (() -> Unit)? = null

    val toggle: JButton = JButton("Filters")

    init {
        val actives = ArrayList<() -> Boolean>()
        for (f in filters) {
            val fieldId = f.text("fieldId", f.text("id"))
            if (fieldId.isBlank()) continue
            val label = f.text("label", fieldId)
            val stereotype = f.text("stereotype")
            val dataType = f.text("dataType")
            val cell = verticalPanel(2)
            cell.isOpaque = false
            val caption = JBLabel(plain(label))
            caption.foreground = ToneColors.secondaryText()
            caption.alignmentX = Component.LEFT_ALIGNMENT
            cell.add(caption)

            val widget: JComponent = when {
                stereotype == "dateRange" -> dateRange(fieldId, label, actives)
                stereotype == "numberRange" -> numberRange(fieldId, label, actives)
                stereotype == "multiSelect" -> multiSelect(fieldId, f.arr("options"), actives)
                stereotype == "select" || f.arr("options").isNotEmpty() -> select(fieldId, f.arr("options"), actives)
                dataType == "bool" -> yesNo(fieldId, actives)
                else -> textFilter(fieldId, onApply, actives)
            }
            // IJ-03: the caption NAMES its filter (setLabelFor + accessible name) — the filter inputs
            // were unnamed edit boxes to a screen reader. A range names its two ends itself.
            if (stereotype != "dateRange" && stereotype != "numberRange") caption.labelling(widget)
            widget.alignmentX = Component.LEFT_ALIGNMENT
            cell.add(widget)
            panel.add(cell)
        }
        activeCount = { actives.count { it() } }

        if (inline) {
            val searchCell = verticalPanel(2).apply { isOpaque = false }
            searchCell.add(JBLabel(" "))
            val searchButton = JButton(plain(searchLabel)).apply { addActionListener { onApply() } }
            searchButton.alignmentX = Component.LEFT_ALIGNMENT
            searchCell.add(searchButton)
            panel.add(searchCell)
        } else {
        val buttons = JPanel(FlushFlowLayout(JBUI.scale(4))).apply { isOpaque = false }
        buttons.add(JButton("Apply").apply { addActionListener { onApply(); refreshToggle() } })
        buttons.add(JButton("Clear").apply {
            addActionListener {
                clearers.forEach { it() }
                alsoClear?.invoke()
                onApply()
                refreshToggle()
            }
        })
        val buttonsCell = verticalPanel(2).apply { isOpaque = false }
        buttonsCell.add(JBLabel(" "))
        buttons.alignmentX = Component.LEFT_ALIGNMENT
        buttonsCell.add(buttons)
        panel.add(buttonsCell)

        toggle.addActionListener {
            panel.isVisible = !panel.isVisible
            panel.parent?.revalidate()
            panel.parent?.repaint()
        }
        }
    }

    /** Empty every widget (no search). */
    fun clear() {
        clearers.forEach { it() }
        refreshToggle()
    }

    /** Write the current filter values into [state] (absent widgets contribute nothing). */
    fun collectInto(state: MutableMap<String, Any?>) {
        // a cleared widget must not leave its previous value behind in the state
        for (k in ownKeys) state.remove(k)
        for (c in collectors) c(state)
        refreshToggle()
    }

    /** Set the widgets from [values] (a saved view's snapshot): clear everything, then apply. */
    fun applyValues(values: Map<String, Any?>) {
        clearers.forEach { it() }
        for (a in appliers) a(values)
        refreshToggle()
    }

    private fun refreshToggle() {
        val n = activeCount()
        toggle.text = if (n > 0) "Filters ($n)" else "Filters"
    }

    // ── widgets ────────────────────────────────────────────────────────────────────────

    private fun textFilter(fieldId: String, onApply: () -> Unit, actives: MutableList<() -> Boolean>): JComponent {
        val tf = JBTextField(10)
        tf.addActionListener { onApply() }
        collectors.add { st -> tf.text.trim().takeIf { it.isNotEmpty() }?.let { st[fieldId] = it } }
        clearers.add { tf.text = "" }
        appliers.add { v -> v[fieldId]?.let { tf.text = it.toString() } }
        actives.add { tf.text.isNotBlank() }
        return tf
    }

    private fun yesNo(fieldId: String, actives: MutableList<() -> Boolean>): JComponent {
        val combo = ComboBox(DefaultComboBoxModel(arrayOf("", "Yes", "No")))
        collectors.add { st ->
            when (combo.selectedIndex) {
                1 -> st[fieldId] = true
                2 -> st[fieldId] = false
            }
        }
        clearers.add { combo.selectedIndex = 0 }
        appliers.add { v ->
            combo.selectedIndex = when (v[fieldId]) {
                true, "true" -> 1
                false, "false" -> 2
                else -> 0
            }
        }
        actives.add { combo.selectedIndex > 0 }
        return combo
    }

    private fun select(fieldId: String, options: List<JsonNode>, actives: MutableList<() -> Boolean>): JComponent {
        val labels = arrayOf("") + options.map { it.text("label", it.text("value")) }.toTypedArray()
        val values = listOf("") + options.map { it.text("value") }
        val combo = ComboBox(DefaultComboBoxModel(labels))
        collectors.add { st ->
            val i = combo.selectedIndex
            if (i > 0) st[fieldId] = values[i]
        }
        clearers.add { combo.selectedIndex = 0 }
        appliers.add { v -> val i = values.indexOf(v[fieldId]?.toString()); combo.selectedIndex = if (i >= 0) i else 0 }
        actives.add { combo.selectedIndex > 0 }
        return combo
    }

    private fun multiSelect(fieldId: String, options: List<JsonNode>, actives: MutableList<() -> Boolean>): JComponent {
        val selected = LinkedHashSet<String>()
        val button = JButton("Any")
        fun refresh() {
            button.text = plain(if (selected.isEmpty()) "Any" else selected.joinToString(", ").let {
                if (it.length > 24) "${selected.size} selected" else it
            })
        }
        button.addActionListener {
            val menu = JBPopupMenu()
            for (opt in options) {
                val value = opt.text("value")
                val item = JBCheckBoxMenuItem()
                item.text = plain(opt.text("label", value))
                item.isSelected = value in selected
                item.addActionListener {
                    if (item.isSelected) selected.add(value) else selected.remove(value)
                    refresh()
                }
                menu.add(item)
            }
            menu.show(button, 0, button.height)
        }
        collectors.add { st -> if (selected.isNotEmpty()) st[fieldId] = selected.toList() }
        clearers.add { selected.clear(); refresh() }
        appliers.add { v ->
            selected.clear()
            when (val raw = v[fieldId]) {
                is List<*> -> raw.forEach { it?.let { x -> selected.add(x.toString()) } }
                is String -> raw.split(",").map { it.trim() }.filter { it.isNotEmpty() }.forEach { selected.add(it) }
            }
            refresh()
        }
        actives.add { selected.isNotEmpty() }
        return button
    }

    private fun numberRange(fieldId: String, label: String, actives: MutableList<() -> Boolean>): JComponent {
        val from = JBTextField(5)
        val to = JBTextField(5)
        val row = rangeRow(from, to, label)
        collectors.add { st ->
            from.text.trim().replace(',', '.').toDoubleOrNull()?.let { st["${fieldId}_from"] = it }
            to.text.trim().replace(',', '.').toDoubleOrNull()?.let { st["${fieldId}_to"] = it }
        }
        clearers.add { from.text = ""; to.text = "" }
        appliers.add { v ->
            v["${fieldId}_from"]?.let { from.text = it.toString() }
            v["${fieldId}_to"]?.let { to.text = it.toString() }
        }
        actives.add { from.text.isNotBlank() || to.text.isNotBlank() }
        return row
    }

    private fun dateRange(fieldId: String, label: String, actives: MutableList<() -> Boolean>): JComponent {
        val from = DateField()
        val to = DateField()
        val row = rangeRow(from, to, label)
        collectors.add { st ->
            from.isoValue.takeIf { it.isNotEmpty() }?.let { st["${fieldId}_from"] = it }
            to.isoValue.takeIf { it.isNotEmpty() }?.let { st["${fieldId}_to"] = it }
        }
        clearers.add { from.clear(); to.clear() }
        appliers.add { v ->
            (v["${fieldId}_from"] as? String)?.let { from.setIso(it) }
            (v["${fieldId}_to"] as? String)?.let { to.setIso(it) }
        }
        actives.add { from.isoValue.isNotEmpty() || to.isoValue.isNotEmpty() }
        return row
    }

    private fun rangeRow(from: JComponent, to: JComponent, label: String): JComponent {
        val row = JPanel(FlushFlowLayout(JBUI.scale(4)))
        row.isOpaque = false
        row.add(from)
        row.add(JBLabel("–"))
        row.add(to)
        // each end of a range is its own input: "Added from" / "Added to" (IJ-03)
        JBLabel(plain("$label from")).labelling(from)
        JBLabel(plain("$label to")).labelling(to)
        return row
    }
}
