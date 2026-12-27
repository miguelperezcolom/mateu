import { chromeText } from '@infra/ui/chromeTexts.ts'
import { openConfirmDialog } from '@infra/ui/confirmDialog.ts'
/**
 * Centralised dirty-state guard.
 *
 * Single source of truth for "the user has unsaved changes in the current form".
 * Every navigation entry point — in-app menu navigation (mateu-app.selectRoute),
 * browser back/forward (mateu-ui popstate) and page reload/close (beforeunload) —
 * consults this guard before letting the user leave a dirty form.
 *
 * Dirty state is fed by the `dirty` / `clean` DOM events that bubble up to
 * `document` from:
 *   - mateu-component, when a field value actually changes on a form annotated
 *     with @ConfirmOnNavigationIfDirty, and
 *   - ConnectedElement, when the backend returns a MarkAsDirty / MarkAsClean command.
 * The guard wires those listeners once, so the state lives in exactly one place
 * instead of being mirrored inside mateu-app.
 *
 * An open dialog or drawer is a scope of its own (the event's composed path says which one it
 * came from): closing it by hand — ✕, Esc, the backdrop, a Cancel inside it — asks through
 * confirmDiscard(overlay) about ITS form only, so a crud create/edit drawer no longer drops what
 * was typed without a word, and a clean drawer over a dirty page closes without asking.
 */
class DirtyGuard {
    /** Unsaved changes on the PAGE itself (anything outside an open dialog/drawer). */
    private _dirty = false
    /**
     * Unsaved changes held by an open overlay (mateu-drawer / mateu-dialog), one entry per
     * overlay. An overlay's form is a scope of its own: closing it asks about ITS edits only, and
     * discarding them leaves the page's own state alone (the page behind may be dirty too).
     */
    private _overlays = new Map<EventTarget, { dirty: boolean, hold: boolean }>()
    private _installed = false
    /** The question is on screen: whatever else would ask waits for its answer. */
    private _asking = false
    /** Shows the question (a test answers it in its place). */
    ask = openConfirmDialog

    private _message?: string
    private _discardMessage?: string

    /** Message shown in the confirmation dialog: in the page's language when it is asked (the
     *  server's locale lands after this module is built — W-4); assign to override it. */
    get message(): string { return this._message ?? chromeText('unsavedChanges') }
    set message(text: string) { this._message = text }

    /** Message shown when closing an overlay (dialog/drawer) that holds unsaved changes. */
    get discardMessage(): string { return this._discardMessage ?? chromeText('unsavedChangesInOverlay') }
    set discardMessage(text: string) { this._discardMessage = text }

    /**
     * Idempotent. Wires the document-level `dirty` / `clean` listeners and the
     * `beforeunload` guard. Safe to call from more than one component — only the
     * first call takes effect.
     */
    install(): void {
        if (this._installed) return
        this._installed = true
        document.addEventListener('dirty', this._onDirty)
        document.addEventListener('clean', this._onClean)
        window.addEventListener('beforeunload', this._onBeforeUnload)
    }

    private _onDirty = (e: Event) => {
        const overlay = overlayOfEvent(e)
        if (overlay) this._scope(overlay).dirty = true
        else this._dirty = true
    }

    /**
     * Two kinds of `clean`: a tracked form (re)LOADING (`detail.reason === 'load'`, sent by
     * mateu-component) cleans only the scope it lives in; a MarkAsClean COMMAND from the server
     * (no reason) is authoritative — sent from outside any overlay (the crud host after a save)
     * it cleans everything, sent from inside one it cleans that overlay.
     */
    private _onClean = (e: Event) => {
        const overlay = overlayOfEvent(e)
        const isLoad = (e as CustomEvent)?.detail?.reason === 'load'
        if (overlay) {
            const scope = this._overlays.get(overlay)
            if (!scope) return
            if (isLoad && scope.hold) {
                // the server re-sent the overlay in place (a refused save with its error banner):
                // the form reloads with the values the user typed, which are still unsaved
                scope.hold = false
                return
            }
            this._overlays.delete(overlay)
            return
        }
        this._dirty = false
        if (!isLoad) this._overlays.clear()
    }

    private _onBeforeUnload = (e: BeforeUnloadEvent) => {
        if (this.dirty) {
            // Triggers the browser's native "Leave site?" prompt on reload/close.
            e.preventDefault()
            e.returnValue = ''
        }
    }

    private _scope(overlay: EventTarget) {
        let scope = this._overlays.get(overlay)
        if (!scope) {
            scope = { dirty: false, hold: false }
            this._overlays.set(overlay, scope)
        }
        return scope
    }

    /** Anything on screen — the page or an open overlay — holds unsaved changes. */
    get dirty(): boolean {
        if (this._dirty) return true
        for (const scope of this._overlays.values()) if (scope.dirty) return true
        return false
    }

    markDirty(): void {
        this._dirty = true
    }

    markClean(): void {
        this._dirty = false
        this._overlays.clear()
    }

    /**
     * Single decision point for user-initiated navigation away from a form.
     * Returns true when navigation may proceed now. With unsaved changes it asks, in Mateu's own
     * dialog, and returns false: `again` — the caller's same step — runs once the user chose to
     * leave, when there is nothing unsaved any more. A caller that cannot run its step later gives
     * no `again` and is answered on the spot, by the browser's own window.
     */
    confirmLeave(again?: () => void, onStay?: () => void): boolean {
        if (!this.dirty) return true
        return this._ask(this.message, () => this.markClean(), again, onStay)
    }

    /** {@link confirmLeave} for a caller that can wait for the answer. */
    mayLeave(): Promise<boolean> {
        return new Promise(resolve => {
            if (this.confirmLeave(() => resolve(true), () => resolve(false))) resolve(true)
        })
    }

    private _ask(message: string, forget: () => void,
                 again?: () => void, onStay?: () => void): boolean {
        if (!again) {
            const proceed = window.confirm(message)
            if (proceed) forget()
            return proceed
        }
        if (this._asking) {
            onStay?.()
            return false
        }
        this._asking = true
        this.ask({
            header: chromeText('unsavedChangesTitle'), message,
            confirmationText: chromeText('discardChanges'), denialText: chromeText('keepEditing'), destructive: true,
        }, () => {
            this._asking = false
            forget()
            again()
        }, undefined, () => {
            this._asking = false
            onStay?.()
        })
        return false
    }

    /** Does THIS overlay (dialog/drawer) hold unsaved changes? */
    overlayDirty(overlay: EventTarget): boolean {
        return !!this._overlays.get(overlay)?.dirty
    }

    /**
     * The user closes an overlay (✕, Esc, the backdrop, a Cancel inside it): when ITS form holds
     * unsaved changes, ask first. True = it may close; false = keep it open with what was typed
     * until the user chooses to discard: the overlay's scope is dropped and `again` runs
     * (see {@link confirmLeave}).
     * A close the SERVER commands (CloseModal after a save) never comes through here.
     */
    confirmDiscard(overlay: EventTarget, again?: () => void, onStay?: () => void): boolean {
        if (!this.overlayDirty(overlay)) return true
        return this._ask(this.discardMessage, () => this._overlays.delete(overlay), again, onStay)
    }

    /**
     * The server re-sent an open overlay in place: if it holds unsaved changes they survive the
     * reload its form is about to do (the next load-`clean` from inside it is not a save).
     */
    holdThroughReload(overlay: EventTarget): void {
        const scope = this._overlays.get(overlay)
        if (scope?.dirty) scope.hold = true
    }

    /** The overlay is gone (closed or torn down): its unsaved changes go with it. */
    release(overlay: EventTarget): void {
        this._overlays.delete(overlay)
    }
}

const OVERLAY_TAGS = new Set(['mateu-drawer', 'mateu-dialog'])

/** The innermost open overlay an event was dispatched from, if any. */
function overlayOfEvent(e: Event): Element | undefined {
    const path = typeof e?.composedPath === 'function' ? e.composedPath() : []
    for (const node of path) {
        if ((node as Element)?.localName && OVERLAY_TAGS.has((node as Element).localName)) {
            return node as Element
        }
    }
    return undefined
}

/**
 * The innermost dialog/drawer that contains `el` (or is `el`), crossing shadow roots — the scope
 * a leave action pressed inside an overlay belongs to.
 */
export function enclosingOverlay(el: Node | null | undefined): Element | undefined {
    let node: Node | null | undefined = el
    while (node) {
        if ((node as Element).localName && OVERLAY_TAGS.has((node as Element).localName)) {
            return node as Element
        }
        node = node.parentNode ?? ((node as ShadowRoot).host as Node | undefined) ?? null
    }
    return undefined
}

export const dirtyGuard = new DirtyGuard()
