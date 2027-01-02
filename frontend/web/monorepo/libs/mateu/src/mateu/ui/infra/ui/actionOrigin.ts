/**
 * Where an action request came from — the request's `origin` (RunActionRqDto.origin): how it was
 * set off, the control that fired it and the field it belongs to. The server reads it as
 * `httpRequest.actionOrigin()`; it is informative (never an authorisation input).
 *
 * Most controls dispatch `action-requested` on their own (forty-odd components), so the KIND is
 * not threaded through each of them: a capture listener remembers the user's last input, and an
 * action requested right after a click is a `click`, right after a key with no click following it
 * a `shortcut` (Enter/Space on a button also fires a click, which wins). The callers that know
 * better say so explicitly with `_origin` on the detail (triggers, subscribed events, server
 * commands) or run inside `withOriginKind` (an AI agent operating the screen).
 */

export type ActionTriggerKind = 'click' | 'shortcut' | 'trigger' | 'event' | 'agent' | 'system'

export interface ActionOriginWire {
    kind: ActionTriggerKind
    controlId?: string
    fieldId?: string
}

/** How long after the user's input an action still counts as caused by it, in ms. */
export const INPUT_WINDOW_MS = 400

export interface LastInput {
    kind: 'pointer' | 'keyboard'
    at: number
}

let lastInput: LastInput | undefined
let forcedKind: ActionTriggerKind | undefined
let installed = false
let inputs = 0

/** How many real clicks and keys the person has made: a request after a new one is theirs, not a loop's. */
export const userInputCount = (): number => inputs

/** Remembers the user's last click/key (capture phase, so no component can hide it). */
export function installActionOriginTracker(doc: Document = document): void {
    if (installed) return
    // scrolling through rows that load as one goes asks for page after page: the person's doing too
    for (const gesture of ['wheel', 'touchmove']) {
        doc.addEventListener(gesture, e => { if (e.isTrusted) inputs++ }, { capture: true, passive: true })
    }
    installed = true
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
    doc.addEventListener('click', (e) => { if (e.isTrusted) inputs++; lastInput = { kind: 'pointer', at: now() } }, true)
    doc.addEventListener('keydown', (e) => { if (e.isTrusted) inputs++; lastInput = { kind: 'keyboard', at: now() } }, true)
}

/** Runs `body` with every action it requests marked as `kind` (an agent's operations). */
export function withOriginKind<T>(kind: ActionTriggerKind, body: () => T): T {
    const previous = forcedKind
    forcedKind = kind
    try {
        return body()
    } finally {
        forcedKind = previous
    }
}

/** The kind the user's last input gives an action requested `now`; undefined when none is recent. */
export function kindOfInput(input: LastInput | undefined, now: number): ActionTriggerKind | undefined {
    if (!input || now - input.at > INPUT_WINDOW_MS || now < input.at) return undefined
    return input.kind === 'pointer' ? 'click' : 'shortcut'
}

/** The id a control is known by: its own id, else the action id it carries. */
export function controlIdOf(el: Element | null | undefined): string | undefined {
    if (!el) return undefined
    const id = (el as HTMLElement).id || el.getAttribute?.('data-action-id') || ''
    return id.trim() || undefined
}

/** The field a control belongs to: `_fieldId` in the parameters, else the nearest field host. */
export function fieldIdOf(parameters: Record<string, unknown> | undefined,
                          el: Element | null | undefined): string | undefined {
    const declared = parameters?.['_fieldId']
    if (typeof declared === 'string' && declared.trim()) return declared.trim()
    let node: any = el
    while (node) {
        const fieldId = node?.field?.fieldId ?? node?.getAttribute?.('data-field-id')
        if (typeof fieldId === 'string' && fieldId) return fieldId
        node = node.parentNode ?? (node as ShadowRoot).host
    }
    return undefined
}

/**
 * The origin of an action request: an explicit `_origin` wins; then an agent scope; then the
 * user's last input (with the control and field it came from). Undefined when nothing is known —
 * the request then carries no origin and the server reads `unknown`.
 */
export function actionOriginOf(detail: { _origin?: ActionOriginWire, parameters?: Record<string, unknown> } | undefined,
                         control: Element | null | undefined,
                         now: number = typeof performance !== 'undefined' ? performance.now() : Date.now(),
                         input: LastInput | undefined = lastInput): ActionOriginWire | undefined {
    const explicit = detail?._origin
    if (explicit?.kind) return clean(explicit)
    const kind = forcedKind ?? kindOfInput(input, now)
    if (!kind) return undefined
    return clean({ kind, controlId: controlIdOf(control), fieldId: fieldIdOf(detail?.parameters, control) })
}

function clean(origin: ActionOriginWire): ActionOriginWire {
    const out: ActionOriginWire = { kind: origin.kind }
    if (origin.controlId) out.controlId = origin.controlId
    if (origin.fieldId) out.fieldId = origin.fieldId
    return out
}

/** Test hook: forget the last input and any scope. */
export function resetActionOrigin(): void {
    lastInput = undefined
    forcedKind = undefined
}
