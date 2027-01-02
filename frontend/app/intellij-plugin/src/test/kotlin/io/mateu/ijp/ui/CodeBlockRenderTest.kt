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
}
