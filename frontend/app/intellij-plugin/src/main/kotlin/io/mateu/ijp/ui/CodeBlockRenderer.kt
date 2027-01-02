package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.openapi.editor.colors.EditorColorsManager
import com.intellij.openapi.ide.CopyPasteManager
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBScrollPane
import com.intellij.util.ui.JBUI
import com.intellij.util.ui.UIUtil
import java.awt.BorderLayout
import java.awt.Font
import java.awt.datatransfer.StringSelection
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JPanel
import javax.swing.JTextArea
import javax.swing.ScrollPaneConstants

private val COPY_TEXTS = mapOf(
    "en" to ("Copy" to "Copied"),
    "es" to ("Copiar" to "Copiado"),
    "fr" to ("Copier" to "Copié"),
    "de" to ("Kopieren" to "Kopiert"),
    "pt" to ("Copiar" to "Copiado"),
    "it" to ("Copia" to "Copiato"),
)

/**
 * A `Code` block: the code in the editor's monospaced font, captioned with its file name or its
 * language, with a button that copies it. The text goes as it is: a `${'$'}{…}` in code is code,
 * never a template of ours. The web's diff (`before`) and clickable lines are not drawn here.
 */
fun renderCodeBlock(metadata: JsonNode): JComponent {
    val code = metadata.path("code").asText("")
    val caption = metadata.path("fileName").asText("").ifBlank { metadata.path("language").asText("") }
    val (copy, copied) = ChromeLanguage.pick(MoneyValues.uiLocale(), COPY_TEXTS)
    val first = metadata.path("firstLine").asInt(1)
    val lines = code.split("\n")
    val shown = if (!metadata.path("lineNumbers").asBoolean(false)) code else {
        val width = (first + lines.size - 1).toString().length
        lines.mapIndexed { i, line -> (first + i).toString().padStart(width) + "  " + line }.joinToString("\n")
    }
    val scheme = EditorColorsManager.getInstance().globalScheme
    val text = JTextArea(shown).apply {
        isEditable = false
        font = Font(scheme.editorFontName, Font.PLAIN, UIUtil.getLabelFont().size)
        lineWrap = metadata.path("wrapLines").asBoolean(false)
        border = JBUI.Borders.empty(8)
        getAccessibleContext().accessibleName = caption.ifBlank { "code" }
    }
    val button = JButton(plain(copy))
    button.addActionListener {
        // what is copied is the code, never the line numbers beside it
        CopyPasteManager.getInstance().setContents(StringSelection(code))
        button.text = plain(copied)
        javax.swing.Timer(2000) { button.text = plain(copy) }.apply { isRepeats = false }.start()
    }
    val header = JPanel(BorderLayout()).apply {
        add(JBLabel(plain(caption)), BorderLayout.WEST)
        add(button, BorderLayout.EAST)
    }
    return JPanel(BorderLayout(0, JBUI.scale(2))).apply {
        add(header, BorderLayout.NORTH)
        add(
            JBScrollPane(text, ScrollPaneConstants.VERTICAL_SCROLLBAR_NEVER, ScrollPaneConstants.HORIZONTAL_SCROLLBAR_AS_NEEDED),
            BorderLayout.CENTER,
        )
    }
}
