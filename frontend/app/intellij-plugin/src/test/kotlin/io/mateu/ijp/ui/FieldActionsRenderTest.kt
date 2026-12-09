package io.mateu.ijp.ui

import javax.swing.JTextField

/** A field's action buttons are drawn after its input and run their action with the field and its value. */
class FieldActionsRenderTest : RenderTestCase() {

    private val metadata = """{"type":"FormField","fieldId":"description","label":"Description","dataType":"string",
        "stereotype":"regular","fieldActions":[
        {"actionId":"fieldaction-description-review","icon":"vaadin:eye","label":"Review"},
        {"actionId":"fieldaction-description-cleanUp","label":"Clean up"}]}"""

    fun testEachActionIsANamedButtonThatSendsTheFieldAndWhatItHoldsNow() {
        val ctx = context()
        val c = renderFormField(ctx, json(metadata), json("""{"description":"Hello"}"""), json("{}"))
        val actionButtons = buttons(c).filter { (it as javax.swing.JComponent).getClientProperty(FIELD_ACTION_FIELD) == "description" }
        assertEquals(listOf("Review", "Clean up"), actionButtons.map { it.getAccessibleContext().accessibleName })
        // the caption still names the input itself
        val input = all(c).filterIsInstance<JTextField>().single()
        assertEquals("Description", input.getAccessibleContext().accessibleName)
        input.text = "Edited"
        actionButtons[1].doClick()
        awaitRequests(1)
        assertEquals("fieldaction-description-cleanUp", server.actionIds().single())
        assertEquals("description", lastParameters().path("_fieldId").asText())
        assertEquals("Edited", lastParameters().path("_value").asText())
        val origin = server.requests.last().path("origin")
        assertEquals("click", origin.path("kind").asText())
        assertEquals("fieldaction-description-cleanUp", origin.path("controlId").asText())
        assertEquals("description", origin.path("fieldId").asText())
    }

    fun testAFieldWithoutActionsDrawsNoExtraButtons() {
        val c = renderFormField(context(), json("""{"fieldId":"name","label":"Name","dataType":"string"}"""), json("{}"), json("{}"))
        assertTrue(buttons(c).none { (it as javax.swing.JComponent).getClientProperty(FIELD_ACTION_FIELD) != null })
    }
}
