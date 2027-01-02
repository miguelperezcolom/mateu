/**
 * Whether focusing `control` would open something over it: Vaadin's date picker on a phone (no
 * typing there, `_noInput`) answers `focus()` with its full-screen calendar. A refused date was
 * then hidden behind it, message and all.
 */
export const opensOnFocus = (control: Element): boolean =>
    (control as Element & { _noInput?: boolean })._noInput === true
    || [...control.children, ...(control.shadowRoot?.children ?? [])].some(opensOnFocus)
