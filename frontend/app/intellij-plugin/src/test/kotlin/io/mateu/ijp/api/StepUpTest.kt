package io.mateu.ijp.api

import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpServer
import junit.framework.TestCase
import java.net.InetSocketAddress
import java.util.Locale

/**
 * Step-up on the desktop: a held answer becomes a question, what the user types goes to
 * `_step-up-verify`, and the SAME request is repeated once with the proof the server issued.
 */
class StepUpTest : TestCase() {
    private val mapper = ObjectMapper()

    private val held = """{"commands":[{"type":"StepUpRequired","data":{"challenge":"C","method":"totp","input":"code","prompt":null,"actionId":"transfer"}}],
        "messages":[{"variant":"warning","title":"Confirm it's you","text":"x","duration":0}],"fragments":[]}"""

    override fun tearDown() {
        StepUp.asker = null
        super.tearDown()
    }

    fun testReadsTheChallengeTheVerdictAndDropsTheNotice() {
        val answer = mapper.readTree(held)
        assertEquals(StepUp.Challenge("C", "totp", "code", null, "transfer"), StepUp.challengeOf(answer))
        assertNull(StepUp.challengeOf(mapper.readTree("""{"commands":[{"type":"NavigateTo"}]}""")))
        val shown = StepUp.withoutNotice(answer)
        assertEquals(0, shown.path("commands").size())
        assertEquals(0, shown.path("messages").size())
        assertEquals("P", StepUp.verdictOf(mapper.readTree("""{"fragments":[{"data":{"_stepUp":{"proof":"P"}}}]}""")).proof)
        assertEquals("No", StepUp.verdictOf(mapper.readTree("""{"fragments":[{"data":{"_stepUp":{"error":"No"}}}]}""")).error)
    }

    fun testAsksAgainWithTheServersWordsAndStopsOnCancel() {
        val c = StepUp.challengeOf(mapper.readTree(held))!!
        val errors = mutableListOf<String?>()
        val answers = ArrayDeque(listOf("1", "2"))
        val proof = StepUp.confirm(c, { _, e -> errors.add(e); answers.removeFirstOrNull() },
            { r -> if (r == "2") StepUp.Verdict(proof = "P") else StepUp.Verdict(error = "Wrong") }, "Failed")
        assertEquals("P", proof)
        assertEquals(listOf(null, "Wrong"), errors)
        assertNull(StepUp.confirm(c, { _, _ -> null }, { StepUp.Verdict(proof = "P") }, "Failed"))
        var asked = 0
        assertNull(StepUp.confirm(c, { _, _ -> asked++; "x" }, { throw RuntimeException("net") }, "Failed"))
        assertEquals(StepUp.MAX_ATTEMPTS, asked)
    }

    fun testTextsInSixLanguagesAndTheProvidersPromptWins() {
        assertEquals(setOf("en", "es", "fr", "de", "pt", "it"), StepUp.TEXTS.keys)
        assertEquals("Confirmar", StepUp.texts(Locale.forLanguageTag("es-ES")).confirm)
        val texts = StepUp.texts(Locale.ENGLISH)
        assertEquals("Enter your password.", StepUp.promptOf(StepUp.Challenge("C", "x", "password", null, null), texts))
        assertEquals("SMS", StepUp.promptOf(StepUp.Challenge("C", "x", "code", "SMS", null), texts))
    }

    fun testAHeldActionIsRepeatedOnceWithTheProof() {
        val seen = mutableListOf<Pair<String, String?>>()
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { ex ->
            val rq = mapper.readTree(ex.requestBody.readAllBytes())
            val action = rq.path("actionId").asText()
            val proofHeader = ex.requestHeaders.getFirst(StepUp.HEADER)
            seen.add(action to proofHeader)
            val body = when {
                action == StepUp.VERIFY_ACTION -> """{"fragments":[{"data":{"_stepUp":{"proof":"PROOF"}}}]}"""
                proofHeader == "PROOF" -> """{"messages":[{"variant":"success","title":"","text":"Sent","duration":3000}],"fragments":[]}"""
                else -> held
            }.toByteArray()
            ex.sendResponseHeaders(200, body.size.toLong())
            ex.responseBody.use { it.write(body) }
        }
        server.start()
        try {
            StepUp.asker = { _, _ -> "123456" }
            val client = MateuApiClient("http://127.0.0.1:${server.address.port}", "s1")
            val answer = client.runAction("/transfer", "", "transfer", "T", "c1", mapOf("amount" to 100), emptyMap(), emptyMap())
            assertEquals("Sent", answer.path("messages").path(0).path("text").asText())
            assertEquals(listOf("transfer" to null, StepUp.VERIFY_ACTION to null, "transfer" to "PROOF"), seen)
        } finally {
            server.stop(0)
        }
    }
}
