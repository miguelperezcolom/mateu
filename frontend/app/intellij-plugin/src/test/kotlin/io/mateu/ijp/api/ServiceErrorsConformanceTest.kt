package io.mateu.ijp.api

import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The desktop's leg of conformance/client/service-errors.json: what a failed REST call's body says —
 * the toast's text and the fields it names — read as the servers and every other client read it.
 */
class ServiceErrorsConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpusFile(): File {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/service-errors.json")
            if (f.isFile) return f
            dir = dir.parentFile
        }
        error("conformance/client/service-errors.json not found above ${File("").absolutePath}")
    }

    fun testTheServiceErrorsCorpus() {
        val failures = ArrayList<String>()
        for (c in mapper.readTree(corpusFile()).path("cases")) {
            val body = c.path("body").asText()
            val message = c.path("message").takeUnless { it.isNull }?.asText()
            val fields = c.path("fieldErrors").takeUnless { it.isNull }?.let { n ->
                LinkedHashMap<String, String>().also { m -> n.properties().forEach { (k, v) -> m[k] = v.asText() } }
            }
            if (ServiceErrors.messageOf(body) != message) failures += "${c.path("name").asText()}: message ${ServiceErrors.messageOf(body)}"
            if (ServiceErrors.fieldErrorsOf(body) != fields) failures += "${c.path("name").asText()}: fields ${ServiceErrors.fieldErrorsOf(body)}"
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testAServiceFieldNameLandsOnTheFormField() {
        val ids = listOf("name", "homeworldId", "address-street")
        assertEquals("name", ServiceErrors.fieldTarget("name", ids))
        assertEquals("homeworldId", ServiceErrors.fieldTarget("HomeworldId", ids))
        assertEquals("address-street", ServiceErrors.fieldTarget("address.street", ids))
        assertNull(ServiceErrors.fieldTarget("missing", ids))
    }
}
