package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode

/**
 * The stereotype a field is drawn with: the declared one, except that a field which says it is
 * `multiline` (@Multiline, `multiline: true` in YAML/fluent) and names no other widget is a
 * TEXTAREA — a one-line text field turns the line breaks the user types into spaces. The servers
 * also answer `"textarea"` for @Multiline; this keeps older servers and flag-only fields right.
 * Same rule as libs/mateu `rendersAsTextarea` and React Native's `fieldStereotype`.
 */
object FieldStereotypes {
    fun of(metadata: JsonNode): String {
        val declared = metadata.path("stereotype").let { if (it.isMissingNode || it.isNull) "" else it.asText() }
        val multiline = metadata.path("multiline").let { it.isBoolean && it.booleanValue() }
        return if (multiline && (declared.isEmpty() || declared == "regular")) "textarea" else declared
    }
}
