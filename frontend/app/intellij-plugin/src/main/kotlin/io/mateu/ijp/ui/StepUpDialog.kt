package io.mateu.ijp.ui

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.ui.DialogWrapper
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBPasswordField
import com.intellij.ui.components.JBTextField
import com.intellij.util.ui.JBUI
import io.mateu.ijp.api.StepUp
import java.awt.BorderLayout
import javax.swing.JComponent
import javax.swing.JPanel
import javax.swing.text.JTextComponent

/**
 * "Confirm it's you" (step-up authentication) as an IDE dialog: ONE field — a one-time code, a
 * password or a text, as the server's provider asks. Installed as [StepUp.asker] by the project
 * service; the server checks what was typed and issues the proof.
 */
class StepUpDialog(private val challenge: StepUp.Challenge, private val error: String?) : DialogWrapper(true) {
    private val texts = StepUp.texts(MoneyValues.uiLocale())
    private val field: JTextComponent = if (challenge.input == "password") JBPasswordField() else JBTextField(16)

    init {
        title = texts.title
        setOKButtonText(texts.confirm)
        setCancelButtonText(texts.cancel)
        init()
        if (error != null) setErrorText(error, field)
    }

    override fun createCenterPanel(): JComponent {
        val prompt = JBLabel(plain(StepUp.promptOf(challenge, texts)))
        prompt.labelling(field)
        field.accessibleDescription(error ?: "")
        return JPanel(BorderLayout(0, JBUI.scale(8))).apply {
            add(prompt, BorderLayout.NORTH)
            add(field, BorderLayout.CENTER)
        }
    }

    override fun getPreferredFocusedComponent(): JComponent = field

    private fun value(): String = (if (field is JBPasswordField) String(field.password) else field.text).trim()

    companion object {
        /** Asks on the EDT (the request runs on a background thread) and waits for the answer. */
        fun ask(challenge: StepUp.Challenge, error: String?): String? {
            var answer: String? = null
            ApplicationManager.getApplication().invokeAndWait({
                val dialog = StepUpDialog(challenge, error)
                if (dialog.showAndGet()) answer = dialog.value().takeIf { it.isNotEmpty() }
            }, ModalityState.any())
            return answer
        }

        fun install() {
            StepUp.asker = { challenge, error -> ask(challenge, error) }
        }
    }
}
