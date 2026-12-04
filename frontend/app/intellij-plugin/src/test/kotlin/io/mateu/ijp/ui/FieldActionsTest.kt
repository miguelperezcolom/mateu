package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.ObjectMapper
import io.mateu.ijp.api.ActionOrigin
import junit.framework.TestCase

/** A form field's own actions (`FormFieldDto.fieldActions`): what is read off the wire and what a press sends. */
class FieldActionsTest : TestCase() {

    private val mapper = ObjectMapper()

    fun testTheFieldsActionsAreReadInWireOrderIconOnlyWhenSent() {
        val metadata = mapper.readTree("""{"fieldId":"description","fieldActions":[
            {"actionId":"fieldaction-description-review","icon":"vaadin:eye","label":"Review"},
            {"actionId":"fieldaction-description-cleanUp","label":"Clean up"},
            {"label":"No action"}]}""")
        assertEquals(listOf(
            FieldActions.Action("fieldaction-description-review", "Review", "vaadin:eye"),
            FieldActions.Action("fieldaction-description-cleanUp", "Clean up", null),
        ), FieldActions.of(metadata))
    }

    fun testAFieldWithoutActionsHasNone() {
        assertEquals(emptyList<FieldActions.Action>(), FieldActions.of(mapper.readTree("""{"fieldId":"x"}""")))
    }

    fun testAPressSendsTheFieldItsValueAndAClickOrigin() {
        val action = FieldActions.Action("fieldaction-description-review", "Review", null)
        assertEquals(mapOf("_fieldId" to "description", "_value" to "Hello"), FieldActions.parameters("description", "Hello"))
        assertEquals(ActionOrigin("click", "fieldaction-description-review", "description"), FieldActions.origin(action, "description"))
    }

    fun testTheValueIsTheLiveStatesElseTheDrawnOne() {
        assertEquals("typed", FieldActions.currentValue(mapOf("d" to "typed"), "d") { "drawn" })
        assertNull(FieldActions.currentValue(mapOf("d" to null), "d") { "drawn" })
        assertEquals("drawn", FieldActions.currentValue(emptyMap(), "d") { "drawn" })
    }
}
