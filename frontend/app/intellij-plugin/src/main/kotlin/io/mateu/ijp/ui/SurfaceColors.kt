package io.mateu.ijp.ui

import com.intellij.ui.ColorUtil
import com.intellij.ui.JBColor
import com.intellij.util.ui.UIUtil
import java.awt.Color

/**
 * Neutral surfaces derived from the CURRENT theme, re-evaluated on every paint (a theme switch needs
 * no re-render). Renderers used fixed light greys (#F4F4F5 kanban columns, #E4E6E9 skeletons) that
 * turned into white slabs under a dark theme.
 */
object SurfaceColors {

    /** A quiet band over the panel (kanban columns, grouped areas): the panel nudged toward the text colour. */
    val tint: Color = JBColor.lazy { mix(UIUtil.getPanelBackground(), UIUtil.getLabelForeground(), 0.05) }

    /** A card on that band: the list background (white in light themes, the editor-dark in dark ones). */
    val surface: Color = JBColor.lazy { UIUtil.getListBackground() }

    /** A loading placeholder block: visibly there, never content-strong. */
    val placeholder: Color = JBColor.lazy { mix(UIUtil.getPanelBackground(), UIUtil.getLabelForeground(), 0.12) }

    /** The soft background of something with a colour of its own (a calendar event, a callout):
     *  that colour faintly over the panel, so the label colour still reads in any theme. */
    fun wash(color: Color): Color = JBColor.lazy { mix(UIUtil.getPanelBackground(), Color(color.rgb), 0.17) }

    /** [base] moved [amount] (0..1) of the way to [toward]. */
    fun mix(base: Color, toward: Color, amount: Double): Color = ColorUtil.mix(base, toward, amount)
}

/** A wire colour in any CSS form this plugin reads; unreadable or fully transparent → null. */
internal fun wireColor(value: String): Color? = ElementStyles.color(value)?.takeIf { it.alpha > 0 }

/** An author's colour as a small round dot beside a title. A bare component: it has no accessible
 *  context, so a screen reader never meets it. */
internal class ColorDot(val color: Color) : javax.swing.JComponent() {
    override fun getPreferredSize() = java.awt.Dimension(com.intellij.util.ui.JBUI.scale(14), com.intellij.util.ui.JBUI.scale(8))
    override fun paintComponent(g: java.awt.Graphics) {
        val g2 = g.create() as java.awt.Graphics2D
        g2.setRenderingHint(java.awt.RenderingHints.KEY_ANTIALIASING, java.awt.RenderingHints.VALUE_ANTIALIAS_ON)
        g2.color = color
        val d = com.intellij.util.ui.JBUI.scale(8)
        g2.fillOval(0, (height - d) / 2, d, d)
        g2.dispose()
    }
}
