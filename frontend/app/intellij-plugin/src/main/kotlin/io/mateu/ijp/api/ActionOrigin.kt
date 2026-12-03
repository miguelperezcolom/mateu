package io.mateu.ijp.api

/**
 * Where an action request came from — the request's `origin` (RunActionRqDto.origin), read on the
 * server as `httpRequest.actionOrigin()`: how it was set off (click, shortcut, trigger, event,
 * agent, system), the control that fired it and the field it belongs to. Informative only (client
 * data, never an authorisation input). The web's twin is libs/mateu `infra/ui/actionOrigin.ts`.
 */
data class ActionOrigin(val kind: String, val controlId: String? = null, val fieldId: String? = null) {

    /** The wire shape: blank members left out. */
    fun toWire(): Map<String, String> = buildMap {
        put("kind", kind)
        controlId?.trim()?.takeIf { it.isNotEmpty() }?.let { put("controlId", it) }
        fieldId?.trim()?.takeIf { it.isNotEmpty() }?.let { put("fieldId", it) }
    }

    companion object {
        val CLICK = ActionOrigin("click")
        val SHORTCUT = ActionOrigin("shortcut")
        val TRIGGER = ActionOrigin("trigger")
        val EVENT = ActionOrigin("event")
        val AGENT = ActionOrigin("agent")

        /** What a run tells when its caller did not say: silent = a trigger's, else a press. */
        fun defaultFor(origin: ActionOrigin?, silent: Boolean): ActionOrigin = origin ?: if (silent) TRIGGER else CLICK
    }
}
