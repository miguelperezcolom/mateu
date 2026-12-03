package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.api.ActionOrigin
import io.mateu.ijp.api.text
import io.mateu.ijp.state.AppContext
import java.awt.BorderLayout
import java.awt.Dimension
import java.awt.FlowLayout
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JPanel

/**
 * A form field's own action buttons (`FormFieldDto.fieldActions`, `@FieldAction`): drawn after the
 * input; pressing one runs its `actionId` like any other action, with `_fieldId` (the field's id)
 * and `_value` (what the field holds on screen at that moment) as parameters and a click origin
 * naming the control and the field. The web's twin draws them as suffix buttons of the field.
 */
object FieldActions {

    /** One `FieldActionDto`: icon null when the wire sent none. */
    data class Action(val actionId: String, val label: String, val icon: String?)

    /** The field's actions, in wire order; entries without an `actionId` are skipped. */
    fun of(metadata: JsonNode): List<Action> = metadata.path("fieldActions")
        .takeIf { it.isArray }
        ?.mapNotNull { a ->
            val id = a.text("actionId").trim()
            if (id.isEmpty()) null
            else Action(id, a.text("label").ifBlank { id }, a.text("icon").trim().ifBlank { null })
        }
        .orEmpty()

    /** The request's parameters: the field and the value it holds now. */
    fun parameters(fieldId: String, value: Any?, language: String? = null): Map<String, Any?> =
        linkedMapOf<String, Any?>("_fieldId" to fieldId, "_value" to value).also { if (language != null) it["_language"] = language }

    /** The field's value now: the live state's (edits land there), else what it was drawn with. */
    fun currentValue(state: Map<String, Any?>, fieldId: String, drawn: () -> Any?): Any? =
        if (state.containsKey(fieldId)) state[fieldId] else drawn()

    /** Where the run came from: a click on this action's control, on this field. */
    fun origin(action: Action, fieldId: String): ActionOrigin = ActionOrigin("click", action.actionId, fieldId)
}

/** Client property naming the field a field-action button belongs to. */
const val FIELD_ACTION_FIELD = "mateu.fieldAction.fieldId"

/**
 * [input] followed by one small button per field action, or [input] itself when there are none.
 * The value sent is read at press time from the live component state (the user may have edited it),
 * else the value the field was drawn with ([shown]).
 */
internal fun withFieldActions(
    ctx: AppContext, fieldId: String, actions: List<FieldActions.Action>, input: JComponent, shown: JsonNode,
): JComponent {
    if (actions.isEmpty()) return input
    // the input keeps the row's width (as it had alone in the form's column); the buttons sit after it
    val buttons = JPanel(FlowLayout(FlowLayout.LEFT, 4, 0))
    buttons.isOpaque = false
    for (action in actions) buttons.add(fieldActionButton(ctx, fieldId, action, shown))
    val row = object : JPanel(BorderLayout(4, 0)) {
        // never taller than its content in the form's vertical stack
        override fun getMaximumSize(): Dimension = Dimension(input.maximumSize.width.coerceAtLeast(preferredSize.width), preferredSize.height)
    }
    row.isOpaque = false
    row.add(input, BorderLayout.CENTER)
    row.add(buttons, BorderLayout.EAST)
    row.alignmentX = input.alignmentX
    return row
}

private fun fieldActionButton(ctx: AppContext, fieldId: String, action: FieldActions.Action, shown: JsonNode): JButton {
    val icon = action.icon?.let { wireIcon(it) }
    val button = object : JButton() {
        override fun getMaximumSize(): java.awt.Dimension = preferredSize
    }
    if (icon != null) {
        // an icon the IDE has: a square icon button, the label as its tooltip
        button.icon = icon
        button.putClientProperty("JButton.buttonType", "square")
        button.toolTipText = plainTip(action.label)
    } else {
        // else the label (with the icon's text glyph when it has one)
        val glyph = action.icon?.let { wireIconText(it) }
        button.text = plain(if (glyph != null) "$glyph ${action.label}" else action.label)
    }
    // the name is the label whatever is drawn, so the button announces what it does
    button.accessibleName(action.label)
    button.putClientProperty(FIELD_ACTION_FIELD, fieldId)
    button.addActionListener {
        ctx.runAction(
            action.actionId,
            FieldActions.parameters(fieldId, FieldActions.currentValue(ctx.currentComponentState, fieldId) {
                if (shown.isNull || shown.isMissingNode) null else ctx.mapper.convertValue(shown, Any::class.java)
            }, Multilingual.currentLanguage(ctx, fieldId)),
            origin = FieldActions.origin(action, fieldId),
        )
    }
    return button
}
