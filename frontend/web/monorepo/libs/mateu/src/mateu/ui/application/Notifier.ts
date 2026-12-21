/**
 * Notifier — the toast/notification PORT.
 *
 * The application layer only knows how to describe a toast ({@link ToastMessage}); it must not
 * depend on any design system. A concrete {@link Notifier} adapter is registered by the
 * composition root ({@link setNotifier}):
 *   - the DS-neutral default (infra/notify/neutralNotifier) is installed by mateu-ui at load,
 *     so every renderer gets working toasts out of the box;
 *   - a design-system renderer (e.g. the Vaadin app) may override it with its own widget.
 *
 * This keeps `ui/application` free of `@vaadin` (or any other renderer) imports.
 */

export interface ToastMessage {
    text: string
    /** camelCase position id from the wire, e.g. 'bottomEnd', 'topStretch'. */
    position?: string
    /** severity/theme id from the wire, e.g. 'success', 'error'. */
    variant?: string
    /** auto-dismiss duration in ms. */
    duration?: number
    /** Undoable toast (Message.undoable): label + action dispatched on the initiator. */
    undoLabel?: string
    undoActionId?: string
    undoParameters?: Record<string, unknown>
    /**
     * An inline control handled entirely on the client — "Retry" on a failed request, where
     * there is no server action to dispatch, only a closure that re-runs the call. Takes
     * precedence over the undo control when both are set.
     */
    actionLabel?: string
    onAction?: () => void
    /** the message's title (shown before the text when present) */
    title?: string
    /** toast | sticky | inbox (design/progress-and-notifications.md) */
    persistence?: string | null
    /**
     * The actions the message offers, ready to run (labels resolved). When present they replace
     * the single undo control: a newer server sends the undo as one of them.
     */
    actions?: ToastAction[]
    /** a toast with the same key replaces the one on screen */
    key?: string | null
}

/** One action of a toast, ready to render. */
export interface ToastAction {
    label: string
    style?: string | null
    run: () => void
}

/**
 * How long a toast stays, in ms (0 = until dismissed). An ERROR stays until the user dismisses it,
 * whatever duration it arrived with — in every renderer and backend (owner, 2026-10-12): read in
 * three seconds and gone, the reason a save failed was often never seen. A STICKY message stays too.
 */
export const toastDuration = (message: ToastMessage, fallback: number): number =>
    message.variant === 'error' || message.persistence === 'sticky' ? 0 : (message.duration ?? fallback)

/**
 * The shortest time a toast with a control (Undo, Retry, an action) stays on screen, in ms. WCAG
 * 2.2.1: a declared shorter duration would take the control away before a keyboard or
 * screen-reader user can reach it, so it is raised to this floor.
 */
export const ACTIONABLE_TOAST_MIN_MS = 10000

/**
 * How long a toast stays (0 = until dismissed), knowing whether it offers a control: the
 * {@link toastDuration} rule, with {@link ACTIONABLE_TOAST_MIN_MS} as the floor of an actionable one.
 */
export const toastLifetime = (message: ToastMessage, hasControls: boolean): number => {
    const duration = toastDuration(message, hasControls ? ACTIONABLE_TOAST_MIN_MS : 5000)
    return duration > 0 && hasControls ? Math.max(duration, ACTIONABLE_TOAST_MIN_MS) : duration
}

/**
 * Toasts on screen by key, so one with the same key replaces it (a progress-ish "Syncing… → Synced",
 * a repeated warning). Each notifier registers how to close the toast it drew.
 */
const keyed = new Map<string, () => void>()

/**
 * The key of a "There are validation errors" toast. It stays like any error — but only while it can
 * be true: the next action that succeeds, or the user moving on, retires it
 * ({@link dismissKeyedToast}), and a second refusal replaces it instead of piling up.
 */
export const VALIDATION_TOAST = 'mateu-validation'

/** The title of the server's own refusal of an invalid form (Java ServerConstraintCheck.TITLE). */
const SERVER_VALIDATION_TITLE = 'There are validation errors'

/** The same message, keyed when it is a validation refusal of the server. */
const withValidationKey = (message: ToastMessage): ToastMessage =>
    !message?.key && message?.variant === 'error' && message.title === SERVER_VALIDATION_TITLE
        ? { ...message, key: VALIDATION_TOAST } : message

/** How many toasts were shown so far: what a toast shown later is told apart by. */
let shownCount = 0
const shownAs = new Map<string, number>()

/** A mark of now, for {@link dismissKeyedToast}'s `shownBefore`. */
export const toastMark = (): number => shownCount

/**
 * Closes the toast on screen with `key`, if any. With `shownBefore` (a {@link toastMark}), only if it
 * was already there then: an action's success retires the refusal it answers to, not one that came
 * with its own answer.
 */
export const dismissKeyedToast = (key: string, shownBefore: number = shownCount): void => {
    const close = keyed.get(key)
    if (!close || (shownAs.get(key) ?? 0) > shownBefore) return
    keyed.delete(key)
    try { close() } catch { /* already gone */ }
}

/** Closes the toast on screen with `key` (if any) and remembers how to close the new one. */
export const replaceKeyedToast = (key: string | null | undefined, close: () => void): void => {
    if (!key) return
    const previous = keyed.get(key)
    if (previous && previous !== close) {
        try { previous() } catch { /* already gone */ }
    }
    keyed.set(key, close)
}

/** Forgets a keyed toast once it closed on its own. */
export const forgetKeyedToast = (key: string | null | undefined, close: () => void): void => {
    if (key && keyed.get(key) === close) keyed.delete(key)
}

export interface Notifier {
    /**
     * Show a toast. When {@link ToastMessage.undoActionId} is set, the toast carries an Undo
     * control that dispatches an `action-requested` event on `initiator` with that action id.
     */
    show(message: ToastMessage, initiator: HTMLElement): void
}

/** No-op default so importing the services without a composition root never crashes. */
const noopNotifier: Notifier = {
    show: (message) => console.debug('[mateu] no notifier registered, dropping toast:', message.text),
}

let current: Notifier = noopNotifier

/** Register the concrete adapter. Called by the composition root (mateu-ui / the DS app). */
export function setNotifier(notifier: Notifier): void {
    current = notifier
}

/** The last toasts shown (text only), newest last — what an agent reading the screen is told. */
const RECENT_MAX = 10
const recent: { variant: string, title?: string, text: string }[] = []

export const recentToasts = (): readonly { variant: string, title?: string, text: string }[] => recent

/** Show a toast through the currently registered adapter. */
export function notify(message: ToastMessage, initiator: HTMLElement): void {
    if (message?.text || message?.title) {
        recent.push({ variant: message.variant ?? 'info', ...(message.title ? { title: message.title } : {}), text: message.text ?? '' })
        if (recent.length > RECENT_MAX) recent.splice(0, recent.length - RECENT_MAX)
    }
    const keyedMessage = withValidationKey(message)
    shownCount++
    if (keyedMessage?.key) shownAs.set(keyedMessage.key, shownCount)
    current.show(keyedMessage, initiator)
}
