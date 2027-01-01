import type { ReactiveController, ReactiveControllerHost } from 'lit'

/**
 * The card picked in a queue or in a board of resources is marked at once, and the server is asked
 * to show it. When that fails nothing changed: the mark goes back to the one before, or the screen
 * says one room and the card another.
 */
export class PickRevert implements ReactiveController {
    private asked: { actionId: string, undo: () => void } | undefined

    constructor(host: ReactiveControllerHost) { host.addController(this) }

    /** Before sending `actionId`: how to put the mark back. */
    picking(actionId: string, undo: () => void) { this.asked = { actionId, undo } }

    private readonly ended = (e: Event) => {
        const { actionId, refused } = ((e as CustomEvent).detail ?? {}) as { actionId?: string, refused?: boolean }
        if (!this.asked || actionId !== this.asked.actionId) return
        const { undo } = this.asked
        this.asked = undefined
        if (refused || e.type === 'backend-failed-event') undo()
    }

    // on the way down: the page's api caller stops these on their way up
    hostConnected() {
        document.addEventListener('backend-failed-event', this.ended, true)
        document.addEventListener('backend-succeeded-event', this.ended, true)
    }

    hostDisconnected() {
        document.removeEventListener('backend-failed-event', this.ended, true)
        document.removeEventListener('backend-succeeded-event', this.ended, true)
    }
}
