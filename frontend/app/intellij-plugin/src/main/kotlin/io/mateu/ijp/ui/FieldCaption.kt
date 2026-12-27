package io.mateu.ijp.ui

import com.intellij.ui.components.JBLabel
import com.intellij.util.ui.GraphicsUtil
import java.awt.Dimension
import java.awt.FontMetrics
import java.awt.Graphics
import javax.swing.plaf.basic.BasicHTML

/**
 * The label above a form field. One that does not fit its column goes on in the next line: a Swing
 * label cuts it with an ellipsis instead, and with its end went the required mark, so in a narrow tool
 * window nothing told which fields had to be filled in.
 *
 * It stays a label (its text and what it labels are read from it); only its size and how it is drawn change.
 */
internal class FieldCaption(label: String, required: Boolean = false) :
    JBLabel(plain(if (required) "$label$REQUIRED_MARK" else label)) {

    init { alignmentX = LEFT_ALIGNMENT }

    /** The lines the text takes in a column of [width]. */
    fun linesIn(width: Int): List<String> = if (BasicHTML.isHTMLString(text)) listOf(text) else wrapWords(text.orEmpty(), getFontMetrics(font), width - insets.left - insets.right)

    override fun getPreferredSize(): Dimension = if (isPreferredSizeSet) super.getPreferredSize() else wrappedPreferredSize(this) {
        val single = super.getPreferredSize()
        if (width <= 0) return@wrappedPreferredSize single
        val lines = linesIn(width)
        if (lines.size < 2) single
        else Dimension(width, lines.size * getFontMetrics(font).height + insets.top + insets.bottom)
    }

    override fun setBounds(x: Int, y: Int, width: Int, height: Int) {
        val resized = width != this.width
        super.setBounds(x, y, width, height)
        // its height depends on the width it has just been given: the stack around it makes room for it
        if (resized && preferredSize.height != height) revalidate()
    }

    override fun paintComponent(g: Graphics) {
        val lines = linesIn(width)
        if (lines.size < 2) return super.paintComponent(g)
        val metrics = getFontMetrics(font)
        val g2 = g.create()
        try {
            GraphicsUtil.setupAntialiasing(g2)
            g2.font = font
            g2.color = foreground
            lines.forEachIndexed { i, line -> g2.drawString(line, insets.left, insets.top + metrics.ascent + i * metrics.height) }
        } finally {
            g2.dispose()
        }
    }

    companion object {
        const val REQUIRED_MARK = " *"

        /** [text] in lines no wider than [width]; the required mark never starts one, a word longer than a line is split. */
        fun wrapWords(text: String, metrics: FontMetrics, width: Int): List<String> {
            if (width <= 0 || metrics.stringWidth(text) <= width) return listOf(text)
            val words = text.removeSuffix(REQUIRED_MARK).split(' ').filter { it.isNotEmpty() }.toMutableList()
            if (text.endsWith(REQUIRED_MARK) && words.isNotEmpty()) words[words.lastIndex] += REQUIRED_MARK
            val lines = mutableListOf<String>()
            var line = ""
            for (word in words) {
                val longer = if (line.isEmpty()) word else "$line $word"
                if (metrics.stringWidth(longer) <= width) { line = longer; continue }
                if (line.isNotEmpty()) lines += line
                line = word
                while (metrics.stringWidth(line) > width && line.length > 1) {
                    val fits = (1 until line.length).lastOrNull { metrics.stringWidth(line.substring(0, it)) <= width } ?: 1
                    lines += line.substring(0, fits)
                    line = line.substring(fits)
                }
            }
            if (line.isNotEmpty()) lines += line
            return lines
        }
    }
}
