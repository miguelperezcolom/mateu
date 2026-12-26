package io.mateu.ijp.api

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ArrayNode
import com.fasterxml.jackson.databind.node.ObjectNode
import io.mateu.ijp.ui.ChromeLanguage
import java.util.Locale

/**
 * Step-up authentication on the desktop — the port of libs/mateu `infra/http/stepUp.ts` (keep them in
 * step). The server holds a `@StepUp` action until the request carries a proof it issued: the client
 * reads the challenge off the answer, asks the user ([asker], the plugin's dialog), sends what they
 * typed to `_step-up-verify` and repeats the request with the proof in `X-Mateu-Step-Up`.
 * The client decides nothing: the server checks the proof again.
 */
object StepUp {
    const val HEADER = "X-Mateu-Step-Up"
    const val VERIFY_ACTION = "_step-up-verify"
    const val MAX_ATTEMPTS = 6

    data class Challenge(val challenge: String, val method: String, val input: String, val prompt: String?, val actionId: String?)

    data class Verdict(val proof: String? = null, val error: String? = null)

    /** How the user is asked: what they typed, or null when they cancelled. Null = nobody asks. */
    @Volatile var asker: ((Challenge, String?) -> String?)? = null

    fun challengeOf(answer: JsonNode?): Challenge? {
        val command = answer?.path("commands")?.firstOrNull { it.path("type").asText() == "StepUpRequired" } ?: return null
        val data = command.path("data")
        val challenge = data.path("challenge").takeIf { it.isTextual }?.asText()?.takeIf { it.isNotEmpty() } ?: return null
        fun text(name: String) = data.path(name).takeIf { it.isTextual }?.asText()
        return Challenge(challenge, text("method") ?: "", text("input") ?: "code", text("prompt"), text("actionId"))
    }

    /** The answer once the client asks itself: no command, no notice meant for renderers that cannot ask. */
    fun withoutNotice(answer: JsonNode): JsonNode {
        val copy = answer.deepCopy<JsonNode>()
        if (copy is ObjectNode) {
            val commands = copy.path("commands")
            if (commands is ArrayNode) {
                val kept = commands.filter { it.path("type").asText() != "StepUpRequired" }
                commands.removeAll()
                kept.forEach { commands.add(it) }
            }
            copy.putArray("messages")
        }
        return copy
    }

    /** Set by this client (never by a server) on the answer of an action the user did not confirm. */
    private const val UNCONFIRMED = "_stepUpUnconfirmed"

    /** [withoutNotice], saying why the action did not run: the user [cancelled], or no attempt was accepted. */
    fun unconfirmed(answer: JsonNode, cancelled: Boolean): JsonNode =
        withoutNotice(answer).also { (it as? ObjectNode)?.put(UNCONFIRMED, if (cancelled) "cancelled" else "failed") }

    /** A REST action's call that was not made: its source asked for a step-up nobody confirmed. */
    class NotConfirmed(val cancelled: Boolean) : IllegalStateException("step-up not confirmed")

    /** The user closed the question: nothing ran and nobody has to hear about it. */
    fun wasCancelled(answer: JsonNode?): Boolean = answer?.path(UNCONFIRMED)?.asText() == "cancelled"

    /** The action never ran: the user said no, or no attempt was accepted. */
    fun didNotRun(answer: JsonNode?): Boolean = answer?.path(UNCONFIRMED)?.isTextual == true

    /** Every attempt was refused: the action never ran. */
    fun failed(answer: JsonNode?): Boolean = answer?.path(UNCONFIRMED)?.asText() == "failed"

    fun verdictOf(answer: JsonNode?): Verdict {
        for (fragment in answer?.path("fragments") ?: return Verdict()) {
            val value = fragment.path("data").path("_stepUp")
            val proof = value.path("proof").takeIf { it.isTextual }?.asText()?.takeIf { it.isNotEmpty() }
            if (proof != null) return Verdict(proof = proof)
            val error = value.path("error").takeIf { it.isTextual }?.asText()?.takeIf { it.isNotEmpty() }
            if (error != null) return Verdict(error = error)
        }
        return Verdict()
    }

    /** Asks until the server gives a proof (returned) or the user cancels (null). */
    fun confirm(challenge: Challenge, ask: (Challenge, String?) -> String?, verify: (String) -> Verdict, failedText: String): String? {
        var error: String? = null
        repeat(MAX_ATTEMPTS) {
            val response = ask(challenge, error) ?: return null
            val verdict = try { verify(response) } catch (e: Exception) { Verdict(error = failedText) }
            verdict.proof?.let { return it }
            error = verdict.error ?: failedText
        }
        return null
    }

    data class Texts(
        val title: String, val codePrompt: String, val passwordPrompt: String, val textPrompt: String,
        val confirm: String, val cancel: String, val failed: String,
    )

    val TEXTS: Map<String, Texts> = mapOf(
        "en" to Texts("Confirm it's you", "Enter the code from your authenticator app.", "Enter your password.", "Enter the confirmation.", "Confirm", "Cancel", "Could not check the confirmation. Try again."),
        "es" to Texts("Confirma que eres tú", "Escribe el código de tu aplicación de autenticación.", "Escribe tu contraseña.", "Escribe la confirmación.", "Confirmar", "Cancelar", "No se ha podido comprobar la confirmación. Inténtalo de nuevo."),
        "fr" to Texts("Confirmez votre identité", "Saisissez le code de votre application d’authentification.", "Saisissez votre mot de passe.", "Saisissez la confirmation.", "Confirmer", "Annuler", "Impossible de vérifier la confirmation. Réessayez."),
        "de" to Texts("Bestätigen Sie, dass Sie es sind", "Geben Sie den Code aus Ihrer Authentifizierungs-App ein.", "Geben Sie Ihr Passwort ein.", "Geben Sie die Bestätigung ein.", "Bestätigen", "Abbrechen", "Die Bestätigung konnte nicht geprüft werden. Versuchen Sie es erneut."),
        "pt" to Texts("Confirme que é você", "Digite o código do seu aplicativo de autenticação.", "Digite sua senha.", "Digite a confirmação.", "Confirmar", "Cancelar", "Não foi possível verificar a confirmação. Tente novamente."),
        "it" to Texts("Conferma che sei tu", "Inserisci il codice dalla tua app di autenticazione.", "Inserisci la tua password.", "Inserisci la conferma.", "Conferma", "Annulla", "Impossibile verificare la conferma. Riprova."),
    )

    fun texts(locale: Locale?): Texts = ChromeLanguage.pick(locale, TEXTS)

    /** The prompt the dialog shows: the provider's own, else ours for the input kind. */
    fun promptOf(challenge: Challenge, texts: Texts): String = challenge.prompt?.takeIf { it.isNotBlank() } ?: when (challenge.input) {
        "password" -> texts.passwordPrompt
        "text" -> texts.textPrompt
        else -> texts.codePrompt
    }
}
