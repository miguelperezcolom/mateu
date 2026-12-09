package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import junit.framework.TestCase

/** @Multiline is a text area — same cases as libs/mateu textarea.test.ts and RN fieldStereotype. */
class FieldStereotypesTest : TestCase() {

    private val json = ObjectMapper()

    private fun of(meta: String) = FieldStereotypes.of(json.readTree(meta))

    fun testAMultilineFieldThatNamesNoOtherWidgetIsATextArea() {
        assertEquals("textarea", of("""{"multiline": true}"""))
        assertEquals("textarea", of("""{"multiline": true, "stereotype": "regular"}"""))
        assertEquals("textarea", of("""{"stereotype": "textarea"}"""))
    }

    fun testADeclaredWidgetAndPlainTextKeepTheirStereotype() {
        assertEquals("plainText", of("""{"multiline": true, "stereotype": "plainText"}"""))
        assertEquals("password", of("""{"multiline": true, "stereotype": "password"}"""))
        assertEquals("regular", of("""{"stereotype": "regular"}"""))
        assertEquals("", of("""{}"""))
    }
}
