package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import java.util.Locale
import junit.framework.TestCase

/**
 * The confirmation corpus (conformance/client/confirmation-texts.json) — the same file libs/mateu,
 * Redwood and React Native run: what is asked before an action that declares no texts.
 */
class ActionConfirmationConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpus(): JsonNode {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/confirmation-texts.json")
            if (f.isFile) return mapper.readTree(f)
            dir = dir.parentFile
        }
        error("conformance/client/confirmation-texts.json not found above ${File("").absolutePath}")
    }

    private fun asked(n: JsonNode) = ConfirmationAsked(
        label = n.path("label").textValue(),
        color = n.path("color").textValue(),
        count = if (n.has("count")) n.path("count").asInt() else null,
        name = n.path("name").textValue(),
    )

    fun testWhatTheScreenKnowsOfTheQuestion() {
        val cases = corpus().path("asked")
        assertTrue(cases.size() > 0)
        for (c in cases) {
            assertEquals(
                c.path("name").asText(),
                asked(c.path("expected")),
                ActionConfirmation.askedOf(c.path("action"), c.path("actionId").asText(), c.path("tree"), c.path("state"), c.path("parameters")),
            )
        }
    }

    fun testTheWords() {
        val cases = corpus().path("texts")
        assertTrue(cases.size() > 0)
        for (c in cases) {
            val e = c.path("expected")
            assertEquals(
                c.path("name").asText(),
                ConfirmationTexts(e.path("header").asText(), e.path("message").asText(), e.path("confirmationText").asText(), e.path("denialText").asText(), e.path("destructive").asBoolean()),
                ActionConfirmation.textsOf(c.path("action"), asked(c.path("asked")), Locale.forLanguageTag(c.path("lang").asText())),
            )
        }
    }
}
