package io.mateu.ijp.ui

import javax.swing.JLabel
import javax.swing.JTextArea

/** A `Code` block on Swing: monospaced, captioned with its language, copyable, never interpolated. */
class CodeBlockRenderTest : RenderTestCase() {

    fun testItIsTheCodeWithItsCaptionAndACopyButton() {
        val metadata = mapper.readTree("""{"type":"Code","language":"yaml","code":"a: ${'$'}{state.x}\nb: 2","lineNumbers":true}""")
        val block = renderCodeBlock(metadata)
        val text = all(block).filterIsInstance<JTextArea>().single()
        assertFalse(text.isEditable)
        assertEquals("1  a: ${'$'}{state.x}\n2  b: 2", text.text)
        assertTrue(all(block).filterIsInstance<JLabel>().any { it.text == "yaml" })
        assertEquals(1, buttons(block).size)
    }

    fun testItsNotesAreDrawnUnderTheirLinesWithTheLinesMarked() {
        val content = """{"type":"ClientSide","metadata":{"type":"Text","text":"why?"}}"""
        val metadata = mapper.readTree(
            """{"type":"Code","code":"a\nb\nc\nd","notes":[{"line":2,"endLine":3,"content":$content},{"line":9,"content":$content}]}""",
        )
        val before = java.util.Locale.getDefault()
        java.util.Locale.setDefault(java.util.Locale.ENGLISH)
        val block = try { renderCodeBlock(metadata) { JLabel("why?") } } finally { java.util.Locale.setDefault(before) }
        val shown = all(block).filter { it is JTextArea || it is JLabel }
            .map { if (it is JTextArea) it.text else (it as JLabel).text }
            .filter { it != "" && it != null }.toList()
        assertEquals(
            listOf("  a\n┌ b\n└ c", "Note on lines 2 to 3", "why?", "  d", "Note on line 9", "why?"),
            shown,
        )
    }
}
