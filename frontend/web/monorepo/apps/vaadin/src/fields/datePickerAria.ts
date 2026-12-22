import '@vaadin/date-picker'

/**
 * An open date picker hides the rest of the page from screen readers (`aria-hidden`) and brings it back
 * when its calendar closes. The calendar opens a moment after the picker does, so a date pasted or
 * typed quickly and confirmed with Enter closes the picker first: the page is then hidden after the
 * close, and nothing brings it back — a dialog's own buttons stayed hidden for good. Seen with
 * @vaadin/date-picker 25.3.8.
 */
interface Picker {
    opened?: boolean
    __showOthers?: (() => void) | null
}
type OverlayOpened = (this: Picker, ...args: unknown[]) => void

export const restoringWhenClosed = (opened: OverlayOpened): OverlayOpened => function (...args) {
    opened.apply(this, args)
    if (this.opened || !this.__showOthers) return
    this.__showOthers()
    this.__showOthers = null
}

const picker = customElements.get('vaadin-date-picker')?.prototype as { _onOverlayOpened?: OverlayOpened } | undefined
if (picker?._onOverlayOpened) picker._onOverlayOpened = restoringWhenClosed(picker._onOverlayOpened)
