package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.ui.components.JBLabel
import com.intellij.util.ui.JBUI
import java.awt.Component
import java.awt.Font
import javax.swing.Icon
import javax.swing.JLabel
import javax.swing.JPanel
import javax.swing.table.TableCellRenderer

/** Marks a renderer label the tone decoration gave an icon / tooltip (renderers are reused per cell). */
private const val TONE_DECORATED = "mateu.toneDecorated"

private val tintedIcons = java.util.concurrent.ConcurrentHashMap<String, Icon>()

/** A wire icon (`vaadin:bed`) in a tone's text colour; null when the IDE has no glyph for it. */
internal fun tonedIcon(token: String, tone: String?): Icon? {
    val base = wireIcon(token) ?: return null
    if (tone == null) return base
    val color = ToneColors.text(ToneColors.toneOf(tone))
    return tintedIcons.getOrPut("$token|$tone|${com.intellij.ui.JBColor.isBright()}") {
        runCatching { com.intellij.util.IconUtil.colorize(base, color) }.getOrDefault(base)
    }
}

/**
 * Back-office cells (wave 1 §2) on a prepared table cell [c]: an icon by value (in its tone, its
 * label as text, accessible name and tooltip) and a toned text colour for any non-status cell. A
 * status cell's badge takes its tone in its own renderer. A selected row keeps the selection colours.
 */
internal fun decorateToneCell(
    c: Component, renderer: TableCellRenderer, isStatus: Boolean, column: JsonNode, id: String, row: JsonNode, selected: Boolean,
) {
    val label = c as? JLabel
    val ownsIcon = label != null && renderer !is ImageCellRenderer
    // a renderer label is shared by every cell of its column: undo what the previous cell got
    if (ownsIcon && label!!.getClientProperty(TONE_DECORATED) == true) {
        label.icon = null
        label.toolTipText = null
        label.putClientProperty(TONE_DECORATED, null)
    }
    if (isStatus) return
    val icon = ListingTones.cellIcon(column, id, row)
    if (icon != null && ownsIcon) {
        val drawn = tonedIcon(icon.icon, icon.tone)
        label!!.icon = drawn
        label.iconTextGap = JBUI.scale(6)
        // never colour (or a picture) alone: the label is the text, the name and the tooltip
        label.text = if (drawn != null) icon.label else listOfNotNull(wireIconText(icon.icon), icon.label).joinToString(" ")
        label.toolTipText = plainTip(icon.label)
        label.accessibleContext?.accessibleName = icon.label
        label.putClientProperty(TONE_DECORATED, true)
        if (!selected && icon.tone != null) label.foreground = ToneColors.text(ToneColors.toneOf(icon.tone))
        return
    }
    if (selected) return
    ListingTones.cellTone(column, id, row)?.let { t -> c.foreground = ToneColors.text(ToneColors.toneOf(t)) }
}

/**
 * The summary band of a listing (wave 1 §3): one muted line per `summary.lines[]` — its label
 * emphasised, then «Label value» pairs — a named group ("Summary") whose content is NOT announced as
 * it changes. Hidden while the answer on screen carries no summary.
 */
internal class SummaryBandPanel : JPanel() {
    init {
        layout = javax.swing.BoxLayout(this, javax.swing.BoxLayout.Y_AXIS)
        isOpaque = true
        background = ToneColors.background(ToneColors.Tone.NEUTRAL)
        border = JBUI.Borders.compound(
            JBUI.Borders.customLine(com.intellij.ui.JBColor.border(), 1),
            JBUI.Borders.empty(4, 8),
        )
        isVisible = false
        val name = ChromeLanguage.backOfficeTexts().summary
        accessibleName(name)
    }

    fun show(summary: JsonNode?) {
        removeAll()
        val lines = SummaryBand.lines(summary)
        for (line in lines) {
            val row = JPanel(FlushFlowLayout(JBUI.scale(8))).apply { isOpaque = false; alignmentX = Component.LEFT_ALIGNMENT }
            line.label?.let { l ->
                row.add(JBLabel(plain(l)).apply { font = JBUI.Fonts.smallFont().deriveFont(Font.BOLD) })
            }
            if (line.text.isNotBlank()) {
                row.add(JBLabel(plain(line.text)).apply { font = JBUI.Fonts.smallFont(); foreground = ToneColors.secondaryText() })
            }
            add(row)
        }
        accessibleDescription(SummaryBand.text(lines))
        isVisible = lines.isNotEmpty()
        revalidate()
        repaint()
    }
}
