/** An action button on the app header, next to the app-context selectors. */
export default interface AppHeaderAction {
    actionId: string | undefined
    label: string
    icon: string | undefined
    /** Present: the action renders as a dropdown menu and only these dispatch (they nest: submenus). */
    children: AppHeaderAction[] | undefined
    /** A data-authored shell's button that NAVIGATES inside the app instead of running an action. */
    route?: string | null
    /** The heading of the section this item belongs to inside its menu. */
    section?: string
    /** A separator is drawn before this item in its menu. */
    separatorBefore?: boolean
    /** Disabled by the server. */
    disabled?: boolean
    /** Why it is disabled (`${…}` over appState/appData): tooltip and accessible description. */
    disabledReason?: string
    /** A question (`${…}`) the user confirms before it runs. */
    confirm?: string
    /** Expression over appState/appData: falsy → disabled. */
    enabledWhen?: string
    /** Expression over appState/appData: falsy → not drawn. */
    visibleWhen?: string
}
