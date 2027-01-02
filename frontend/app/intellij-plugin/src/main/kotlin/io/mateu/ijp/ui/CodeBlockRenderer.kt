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
import com.intellij.ui.components.panels.VerticalLayout

private val COPY_TEXTS = mapOf(
    "en" to ("Copy" to "Copied"),
    "es" to ("Copiar" to "Copiado"),
    "fr" to ("Copier" to "Copié"),
    "de" to ("Kopieren" to "Kopiert"),
    "pt" to ("Copiar" to "Copiado"),
    "it" to ("Copia" to "Copiato"),
)

private data class CodeNote(val from: Int, val to: Int, val previous: Boolean, val content: JsonNode)

private data class NoteTexts(val one: String, val several: String, val previous: String)

private val NOTE_TEXTS = mapOf(
    "en" to NoteTexts("Note on line {line}", "Note on lines {line} to {endLine}", "previous version"),
    "es" to NoteTexts("Nota en la línea {line}", "Nota en las líneas {line} a {endLine}", "versión anterior"),
    "fr" to NoteTexts("Note sur la ligne {line}", "Note sur les lignes {line} à {endLine}", "version précédente"),
    "de" to NoteTexts("Notiz zu Zeile {line}", "Notiz zu den Zeilen {line} bis {endLine}", "vorherige Version"),
    "pt" to NoteTexts("Nota na linha {line}", "Nota nas linhas {line} a {endLine}", "versão anterior"),
    "it" to NoteTexts("Nota alla riga {line}", "Nota alle righe da {line} a {endLine}", "versione precedente"),
)

/**
 * A `Code` block: the code in the editor's monospaced font, captioned with its file name or its
 * language, with a button that copies it. The text goes as it is: a `${'$'}{…}` in code is code,
 * never a template of ours. Its `notes` mark their lines and draw their content under the last one; one
 * about a line that is not shown goes at the end. The web's diff (`before`, `sideBySide`) and clickable
 * lines are not drawn here, so a note about the previous text goes at the end too, and says so.
 */
fun renderCodeBlock(metadata: JsonNode, renderNote: (JsonNode) -> JComponent = { JPanel() }): JComponent {
    val code = metadata.path("code").asText("")
    val caption = metadata.path("fileName").asText("").ifBlank { metadata.path("language").asText("") }
    val (copy, copied) = ChromeLanguage.pick(MoneyValues.uiLocale(), COPY_TEXTS)
    val first = metadata.path("firstLine").asInt(1)
    val lines = code.split("\n")
    val numbered = metadata.path("lineNumbers").asBoolean(false)
    val width = (first + lines.size - 1).toString().length
    val notes = metadata.path("notes").toList().map { note ->
        val line = note.path("line").asInt(0)
        val end = note.path("endLine").asInt(0).takeIf { it > 0 } ?: line
        CodeNote(minOf(line, end), maxOf(line, end), note.path("side").asText("") == "before", note.path("content"))
    }
    val last = first + lines.size - 1
    // where each note goes: under its last line, or at the end when that line is not in this text
    val under = notes.groupBy { if (it.previous || it.to !in first..last) last else it.to }
    val gutter = notes.any { !it.previous }
    val shownLines = lines.mapIndexed { i, line ->
        val number = first + i
        val mark = if (!gutter) "" else {
            val note = notes.firstOrNull { !it.previous && number in it.from..it.to }
            when {
                note == null -> "  "
                note.from == note.to -> "● "
                number == note.from -> "┌ "
                number == note.to -> "└ "
                else -> "│ "
            }
        }
        mark + (if (numbered) number.toString().padStart(width) + "  " else "") + line
    }
    val words = ChromeLanguage.pick(MoneyValues.uiLocale(), NOTE_TEXTS)
    val scheme = EditorColorsManager.getInstance().globalScheme
    fun block(from: Int, to: Int) = JTextArea(shownLines.subList(from, to).joinToString("\n")).apply {
        isEditable = false
        font = Font(scheme.editorFontName, Font.PLAIN, UIUtil.getLabelFont().size)
        lineWrap = metadata.path("wrapLines").asBoolean(false)
        border = JBUI.Borders.empty(if (from == 0) 8 else 0, 8, if (to == shownLines.size) 8 else 0, 8)
        getAccessibleContext().accessibleName = caption.ifBlank { "code" }
    }.let {
        JBScrollPane(it, ScrollPaneConstants.VERTICAL_SCROLLBAR_NEVER, ScrollPaneConstants.HORIZONTAL_SCROLLBAR_AS_NEEDED)
    }
    val body = JPanel(VerticalLayout(JBUI.scale(4)))
    var from = 0
    for (line in under.keys.sorted()) {
        val to = line - first + 1
        if (to > from) body.add(block(from, to))
        from = maxOf(from, to)
        for (note in under.getValue(line)) {
            if (!note.content.isObject) continue
            val about = if (note.from == note.to) words.one.replace("{line}", note.to.toString())
            else words.several.replace("{line}", note.from.toString()).replace("{endLine}", note.to.toString())
            body.add(JPanel(BorderLayout(0, JBUI.scale(2))).apply {
                border = JBUI.Borders.empty(4, 24, 4, 8)
                add(JBLabel(plain(if (note.previous) "$about, ${words.previous}" else about)), BorderLayout.NORTH)
                add(renderNote(note.content), BorderLayout.CENTER)
            })
        }
    }
    if (from < shownLines.size) body.add(block(from, shownLines.size))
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
        add(body, BorderLayout.CENTER)
    }
}
