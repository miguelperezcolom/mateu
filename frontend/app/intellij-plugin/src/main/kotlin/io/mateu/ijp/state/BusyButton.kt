package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode

/** Whether the page-wide veil comes for a run (`conformance/client/busy-button.json` `veil`). */
enum class BusyVeil { HIDDEN, SHOWN }

/**
 * What a pressed control shows while its action runs — the port of libs/mateu's `busyButton.ts`,
 * held to conformance/client/busy-button.json:
 *  - [busy]: the control is marked busy (the platform spinner inside it, its width kept, a second
 *    press refused);
 *  - [text]: the words beside the spinner — the action's `busyLabel`, else the control's own label;
 *    null for an icon-only control (the spinner alone);
 *  - [announce]: said ONCE, politely, when the run starts (only a declared `busyLabel`); nothing is
 *    said when it ends — the result's own message speaks for it;
 *  - [veil]: no page-wide veil while a pressed control shows the run.
 */
data class BusyPresentation(
    val busy: Boolean,
    val text: String?,
    val announce: String?,
    val veil: BusyVeil,
)

/** The action's `busyLabel` (ActionDto), trimmed; blank or absent is none. */
fun busyLabelOf(action: JsonNode?): String? =
    action?.path("busyLabel")?.textValue()?.trim()?.ifEmpty { null }

/**
 * The busy presentation of a run of [action] (its wire ActionDto, null for a framework action with
 * none), started from a control showing [label] (null/blank: an icon-only control) — [pressed] false
 * when nothing button-like started it (a shortcut, a trigger, a row click). Pure.
 */
fun busyPresentation(action: JsonNode?, label: String?, pressed: Boolean): BusyPresentation {
    if (action?.path("background")?.asBoolean(false) == true) return BusyPresentation(false, null, null, BusyVeil.HIDDEN)
    val busyLabel = busyLabelOf(action)
    if (!pressed) return BusyPresentation(false, null, busyLabel, BusyVeil.SHOWN)
    val own = label?.trim()?.ifEmpty { null }
    return BusyPresentation(
        busy = true,
        text = if (own == null) null else busyLabel ?: own,
        announce = busyLabel,
        veil = BusyVeil.HIDDEN,
    )
}
