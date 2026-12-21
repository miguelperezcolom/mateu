package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.api.bool
import io.mateu.ijp.api.text
import io.mateu.ijp.state.AppContext
import io.mateu.ijp.state.Expressions
import com.intellij.util.ui.JBUI
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JPopupMenu

/**
 * A Mateu button DTO → a Swing [JButton]. `actionId` (fallback `id`), `label` (fallback actionId),
 * `buttonStyle == "Primary"` → default button, `disabled`. Click dispatches through
 * [AppContext.runAction], passing the button's wire `parameters` (e.g. the conflict dialog's
 * keep-mine/keep-theirs buttons) into the action.
 */
fun renderButton(ctx: AppContext, metadata: JsonNode, listingId: String? = null): JComponent {
    if (isSplitButton(metadata)) return renderSplitButton(ctx, metadata, listingId)
    if (isButtonGroup(metadata)) return renderButtonGroup(ctx, metadata, listingId)
    val id = metadata.text("id")
    val actionId = metadata.text("actionId", id)
    val template = metadata.text("label", actionId)
    // `${state.x}` in a button's label is interpolated, and again on every edit (the web's label
    // follows the state; the desktop showed the raw "Charge ${state.nights} nights")
    val label = if (template.contains("\${")) Expressions.interpolate(template, PageChrome.exprContext(ctx, null)) else template
    // a button keeps its own width in a vertical stack (the web lays it out at its content width)
    val button = object : JButton(plain(label)) {
        override fun getMaximumSize(): java.awt.Dimension = preferredSize
    }
    if (template.contains("\${")) {
        button.putClientProperty(LABEL_TEMPLATE, template)
        ctx.registerLiveLabel(button)
    }
    styleButton(button, metadata)
    // A label rendered as a glyph or an icon leaves the accessible name empty; setting it from
    // the wire label makes every Mateu button announce what it does, whatever it looks like.
    button.accessibleName(label)
    button.isEnabled = !metadata.bool("disabled")
    // A declared shortcut (`@Action(shortcut=…)`): an `alt+<letter>` one IS the button's access key
    // and reserves that letter; any other keeps its binding and takes no automatic letter.
    metadata.text("shortcut").takeIf { it.isNotBlank() }?.let { button.putClientProperty(AccessKeys.SHORTCUT_PROPERTY, it) }
    // The page's primary action gets the platform's DEFAULT-button look (the filled accent button).
    // It used to set "gotItButton" — the Got It tooltip style, dark-on-dark grey under the light
    // theme (the welcome page's "Start check-in" was unreadable) and plain under Darcula.
    if (isPrimary(metadata)) markPrimary(button)
    // A button carrying a `route` (a RouteLink — YAML toolbars, "Back to People") NAVIGATES; its
    // actionId is only the label's echo, and sending it answered 403.
    val route = metadata.text("route")
    val parameters = ctx.jsonToParams(metadata.path("parameters"))
    // §B: shown / enabled by `visibleWhen` / `enabledWhen` (+ `rowsSelectedRequired`) over the live
    // state and selection, the `disabledReason` as tooltip and accessible description, the
    // `confirm` question asked before anything is sent.
    bindActionState(ctx, button, metadata, listingId)
    button.addActionListener {
        // busy (its action is running): a second press is no second submission
        if (BusyButtons.isBusy(button)) return@addActionListener
        val question = ActionTree.actionState(metadata, ctx.actionScope(listingId)).confirm
        // the label the button shows now (a live one follows the state); a glyph or icon-only button
        // has none — busy, it shows the spinner alone
        val shown = button.text?.takeUnless { isGlyphLabel(metadata.text("label")) }
        ActionMenus.confirmThen(button, question, metadata) { ctx.pressButton(actionId, route, parameters, button, shown) }
    }
    return button
}

/** Whether a node's look depends on the state or the selection (it then follows them live). */
internal fun isLiveAction(metadata: JsonNode): Boolean =
    listOf("enabledWhen", "visibleWhen", "disabledReason").any { metadata.path(it).isTextual && metadata.path(it).asText().isNotBlank() } ||
        metadata.bool("rowsSelectedRequired")

/** Applies [metadata]'s §B state to [control] now and, when it depends on the state, on every change. */
internal fun bindActionState(ctx: AppContext, control: JComponent, metadata: JsonNode, listingId: String?) {
    val base = control.toolTipText
    val apply = { ActionMenus.applyState(control, metadata, ctx.actionScope(listingId), base); Unit }
    if (isLiveAction(metadata)) ctx.registerLiveAction(control, apply) else apply()
}

/** Client property holding a button label's `${…}` template. */
const val LABEL_TEMPLATE = "mateu.labelTemplate"

/**
 * The wire's look of a button on Swing: `iconOnLeft` / `iconOnRight` (the IDE glyph, or a symbol),
 * `size` small / large (font and padding), `color` success / error / warning / contrast (the text in
 * that tone, a primary one filled with it) — every button was the same blue default.
 */
internal fun styleButton(button: JButton, metadata: JsonNode) {
    // a glyph-only button (✕, ‹, +) is a square icon button, not a 72px text button (the L&F minimum
    // made a docked panel's ✕ 122px wide)
    if (isGlyphLabel(metadata.text("label"))) {
        button.putClientProperty("JButton.buttonType", "square")
        if (button.toolTipText == null) button.toolTipText = plainTip(metadata.text("actionId").ifBlank { null })
    }
    val (icon, text) = buttonFace(button.text, metadata.text("iconOnLeft"), metadata.text("iconOnRight"))
    if (icon != null) {
        button.icon = icon.first
        if (icon.second) button.horizontalTextPosition = javax.swing.SwingConstants.LEADING
    }
    if (text != button.text) button.text = text
    when (metadata.text("size").lowercase()) {
        "small" -> {
            button.font = button.font.deriveFont(button.font.size2D * 0.85f)
            button.putClientProperty("ActionToolbar.smallVariant", true)
            button.putClientProperty("JComponent.sizeVariant", "small")
        }
        "large" -> {
            button.font = button.font.deriveFont(button.font.size2D * 1.2f)
            button.putClientProperty("JComponent.sizeVariant", "large")
            button.margin = JBUI.insets(6, 16)
        }
    }
    val tone = when (metadata.text("color").lowercase()) {
        "success" -> ToneColors.Tone.SUCCESS
        "error", "danger" -> ToneColors.Tone.DANGER
        "warning" -> ToneColors.Tone.WARNING
        else -> null
    }
    if (tone != null) {
        val solid = ToneColors.solid(tone).first
        if (isPrimary(metadata)) {
            // a primary button in a tone is FILLED with it
            button.putClientProperty("JButton.backgroundColor", solid)
            button.putClientProperty("JButton.focusedBackgroundColor", solid)
            button.putClientProperty("JButton.borderColor", solid)
            button.putClientProperty("JButton.focusedBorderColor", solid)
            button.background = solid
            button.foreground = java.awt.Color.WHITE
        } else {
            // amber text on a light button needs the darker ink to read
            button.foreground = if (tone == ToneColors.Tone.WARNING) java.awt.Color(0x8A, 0x5A, 0x00) else solid
        }
        button.putClientProperty(BUTTON_TONE, tone.name)
    } else if (metadata.text("color").equals("contrast", ignoreCase = true)) {
        button.putClientProperty(BUTTON_TONE, "CONTRAST")
        button.font = button.font.deriveFont(java.awt.Font.BOLD)
    }
}

/**
 * A button's face from its label and its two icon tokens: the IDE glyph of ONE of them as the Swing
 * icon (left wins; `true` = after the text), and the text with the other side's symbol added — a
 * Swing button holds one icon, the web's holds both.
 */
internal fun buttonFace(text: String, left: String, right: String): Pair<Pair<javax.swing.Icon, Boolean>?, String> {
    var t = text
    var icon: Pair<javax.swing.Icon, Boolean>? = null
    if (left.isNotBlank()) {
        val i = wireIcon(left)
        if (i != null) icon = i to false else wireIconText(left)?.let { t = "${plain(it)} $t" }
    }
    if (right.isNotBlank()) {
        val i = wireIcon(right)
        if (i != null && icon == null) icon = i to true
        else (wireIconText(right) ?: ARROW_GLYPHS[WireIcons.bareName(right)])?.let { t = "$t ${plain(it)}" }
    }
    return icon to t
}

private val ARROW_GLYPHS = mapOf(
    "arrow-right" to "→", "angle-right" to "›", "chevron-right" to "›",
    "arrow-left" to "←", "angle-left" to "‹", "chevron-left" to "‹",
    "arrow-up" to "↑", "arrow-down" to "↓",
)

/** Client property naming a button's tone (SUCCESS / DANGER / WARNING / CONTRAST), for tests and probes. */
const val BUTTON_TONE = "mateu.buttonTone"

internal fun isPrimary(metadata: JsonNode) = metadata.text("buttonStyle").equals("Primary", ignoreCase = true)

/** The platform's default-button style (DarculaButtonUI reads this key), without making it the
 *  root pane's default — Enter in a field must not fire a page action. */
internal fun markPrimary(button: JButton) {
    button.putClientProperty(com.intellij.ide.ui.laf.darcula.ui.DarculaButtonUI.DEFAULT_STYLE_KEY, true)
}

/** Client property of a group's trigger holding its menu (the popup is not a child of the trigger). */
const val BUTTON_GROUP_MENU = "mateu.buttonGroupMenu"

/**
 * A ButtonGroup placed in CONTENT travels as a Button carrying its buttons as `children`, with no
 * action of its own (the toolbar group's shape) — before, it drew as one button that did nothing.
 */
fun isButtonGroup(metadata: JsonNode): Boolean =
    metadata.path("children").let { it.isArray && it.size() > 0 } && metadata.text("actionId").isBlank()

/**
 * The group → a "label ▾" button opening a menu of its items (§B: nested groups as submenus up to
 * three levels, section headings, separators, disabled items with their reason), each running its
 * own action or following its route, after its confirmation. The menu is rebuilt each time it opens,
 * so it reflects the current state and selection.
 */
private fun renderButtonGroup(ctx: AppContext, metadata: JsonNode, listingId: String?): JComponent {
    val label = metadata.text("label")
    val trigger = JButton(plain("$label ▾"))
    trigger.accessibleName(label)
    val children = metadata.path("children").filter { it.isObject }
    val build = {
        ActionMenus.popup(label, children, ctx.actionScope(listingId), ActionMenus.pressing(ctx))
            .also { trigger.putClientProperty(BUTTON_GROUP_MENU, it) }
    }
    build()
    bindActionState(ctx, trigger, metadata, listingId)
    val open = { build().show(trigger, 0, trigger.height) }
    trigger.addActionListener { open() }
    opensOnArrowDown(trigger, open)
    return trigger
}

/** ↓ / Alt+↓ on a focused menu trigger opens its menu (the menu-button keyboard pattern). */
private fun opensOnArrowDown(trigger: JButton, open: () -> Unit) {
    trigger.getInputMap(JComponent.WHEN_FOCUSED).put(javax.swing.KeyStroke.getKeyStroke("DOWN"), "mateu.openMenu")
    trigger.getInputMap(JComponent.WHEN_FOCUSED).put(javax.swing.KeyStroke.getKeyStroke("alt DOWN"), "mateu.openMenu")
    trigger.actionMap.put("mateu.openMenu", object : javax.swing.AbstractAction() {
        override fun actionPerformed(e: java.awt.event.ActionEvent?) = open()
    })
}

/** Client property of a split button's ▾ holding its menu. */
const val SPLIT_BUTTON_MENU = "mateu.splitButtonMenu"

/**
 * A SPLIT button (a ButtonGroup with a primary) travels as the PRIMARY Button with `split: true`
 * and the group's other buttons as `children`.
 */
fun isSplitButton(metadata: JsonNode): Boolean =
    metadata.bool("split") && metadata.path("children").let { it.isArray && it.size() > 0 }

/**
 * The split button → the primary as an ordinary [JButton] next to a ▾ [JButton] named "More
 * actions" that opens a [JPopupMenu] of the rest (also on ↓ / Alt+↓ / Space from the keyboard,
 * since it is a focusable button), each item running its action or following its route.
 */
private fun renderSplitButton(ctx: AppContext, metadata: JsonNode, listingId: String?): JComponent {
    val primary = (metadata.deepCopy<JsonNode>() as com.fasterxml.jackson.databind.node.ObjectNode).apply {
        remove("children"); remove("split")
    }
    val panel = javax.swing.JPanel(java.awt.FlowLayout(java.awt.FlowLayout.LEFT, 0, 0))
    panel.isOpaque = false
    panel.add(renderButton(ctx, primary, listingId))
    val more = object : JButton("▾") {
        override fun getMaximumSize(): java.awt.Dimension = preferredSize
    }
    more.accessibleName("More actions")
    more.toolTipText = "More actions"
    more.isEnabled = !metadata.bool("disabled")
    val children = metadata.path("children").filter { it.isObject }
    val build = {
        ActionMenus.popup("More actions", children, ctx.actionScope(listingId), ActionMenus.pressing(ctx))
            .also { more.putClientProperty(SPLIT_BUTTON_MENU, it) }
    }
    build()
    val open = { build().show(more, 0, more.height) }
    more.addActionListener { open() }
    opensOnArrowDown(more, open)
    panel.add(more)
    panel.accessibleName(metadata.text("label", metadata.text("actionId")))
    // a hidden split button hides whole
    if (metadata.path("visibleWhen").isTextual) {
        ctx.registerLiveAction(panel) { panel.isVisible = ActionTree.hasVisibleContent(metadata, ctx.actionScope(listingId)) }
    }
    return panel
}

/** A label of one or two symbols and no letters or digits (✕, ‹, ›, +, ⋯). */
internal fun isGlyphLabel(label: String): Boolean {
    val t = label.trim()
    return t.isNotEmpty() && t.codePointCount(0, t.length) <= 2 && t.none { it.isLetterOrDigit() }
}
