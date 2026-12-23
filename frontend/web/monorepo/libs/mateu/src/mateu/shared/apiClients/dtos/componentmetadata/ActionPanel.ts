import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";

export interface ActionPanelItem {
    label?: string
    actionId?: string
    parameters?: Record<string, unknown> | null
    count?: number | null
    populated?: boolean
    disabled?: boolean
}

export interface ActionPanelCategory {
    title?: string
    actions?: ActionPanelItem[]
}

export default interface ActionPanel extends ComponentMetadata {
    label?: string
    shortcut?: string | null
    categories?: ActionPanelCategory[]
    maxPerCategory?: number
    hideUnpopulatedToggle?: boolean
    /** Drawn IN the page as a link cloud (a record page's related records) instead of behind a trigger. */
    inline?: boolean
    /** The link cloud's columns (the server sends 3 by default; fewer on narrow screens). */
    columns?: number
    /** An action answered with it (a row's "Actions…"): it opens at once, without its trigger. */
    overlay?: boolean
}
