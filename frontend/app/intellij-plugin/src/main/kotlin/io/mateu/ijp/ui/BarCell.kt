package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.ui.JBColor
import com.intellij.util.ui.JBUI
import java.awt.Component
import java.awt.Graphics
import java.awt.Graphics2D
import java.awt.RenderingHints
import java.math.BigDecimal
import java.math.RoundingMode
import javax.swing.JComponent
import javax.swing.JTable
import javax.swing.table.TableCellRenderer

/**
 * A `bar` listing cell (GridColumn dataType `bar`; the row's value is a Bar {start, length, scale,
 * tone, label}) — the IntelliJ port of libs/mateu's barCell.ts, held to the same corpus
 * (conformance/client/bar-cells.json, BackOfficeConformanceTest).
 */
internal object BarCell {

    data class Geometry(val left: Double, val width: Double, val tone: String?, val label: String)

    private val TONES = setOf("success", "warning", "danger", "info", "neutral")
    private const val MIN_WIDTH = 0.5

    private fun finite(n: JsonNode): Double? = when {
        n.isNumber -> n.asDouble().takeIf { it.isFinite() }
        n.isTextual && n.asText().isNotBlank() -> n.asText().trim().toDoubleOrNull()?.takeIf { it.isFinite() }
        else -> null
    }

    private fun round2(n: Double): Double = BigDecimal(n.toString()).setScale(2, RoundingMode.HALF_UP).toDouble()
    private fun clamp(n: Double): Double = n.coerceIn(0.0, 100.0)

    /** At most 2 decimals, no grouping, no trailing zeros ("2593", "0.13"). */
    private fun written(n: Double): String = BigDecimal(round2(n).toString()).stripTrailingZeros().toPlainString()

    private fun toneOf(n: JsonNode): String? {
        if (!n.isTextual) return null
        val t = n.asText().trim().lowercase().let { if (it == "error") "danger" else it }
        return t.takeIf { it in TONES }
    }

    /** The block a bar value draws, or null when the value is not a bar (the cell stays empty). */
    fun geometry(value: JsonNode?): Geometry? {
        if (value == null || !value.isObject) return null
        val length = finite(value.path("length")) ?: return null
        val start = finite(value.path("start")) ?: 0.0
        val scale = finite(value.path("scale"))?.takeIf { it > 0 } ?: 100.0
        var left = clamp(start / scale * 100)
        val right = clamp((start + length) / scale * 100)
        var width = right - left
        if (width < MIN_WIDTH) {
            width = MIN_WIDTH
            if (left + width > 100) left = 100 - width
        }
        val declared = value.path("label")
        val label = if (declared.isTextual && declared.asText().isNotBlank()) declared.asText()
        else "${written(start)} – ${written(start + length)} / ${written(scale)}"
        return Geometry(round2(left), round2(width), toneOf(value.path("tone")), label)
    }
}

/** Paints a bar cell: a track, and the block at its offset in its tone; the label is its tooltip. */
internal class BarCellRenderer : TableCellRenderer {
    override fun getTableCellRendererComponent(
        table: JTable, value: Any?, isSelected: Boolean, hasFocus: Boolean, row: Int, column: Int,
    ): Component {
        val bar = BarCell.geometry(value as? JsonNode)
        return object : JComponent() {
            init {
                isOpaque = true
                background = if (isSelected) table.selectionBackground else table.background
                toolTipText = bar?.label?.let { plainTip(it) }
                getAccessibleContext().accessibleName = bar?.label ?: ""
            }

            override fun paintComponent(g: Graphics) {
                g.color = background
                g.fillRect(0, 0, width, height)
                if (bar == null) return
                val g2 = g.create() as Graphics2D
                try {
                    g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON)
                    val pad = JBUI.scale(6)
                    val h = JBUI.scale(10)
                    val y = (height - h) / 2
                    val track = (width - 2 * pad).coerceAtLeast(1)
                    val arc = JBUI.scale(4)
                    g2.color = JBColor.namedColor("Tag.background", JBColor(0xE8EAED, 0x3C3F41))
                    g2.fillRoundRect(pad, y, track, h, arc, arc)
                    val x = pad + (track * bar.left / 100).toInt()
                    val w = (track * bar.width / 100).toInt().coerceAtLeast(JBUI.scale(2))
                    g2.color = if (bar.tone == null) JBUI.CurrentTheme.Focus.focusColor()
                    else ToneColors.solid(ToneColors.toneOf(bar.tone)).first
                    g2.fillRoundRect(x, y, w, h, arc, arc)
                } finally {
                    g2.dispose()
                }
            }
        }
    }
}
