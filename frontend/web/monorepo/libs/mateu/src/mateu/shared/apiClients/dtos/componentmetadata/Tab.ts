import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";

export default interface Tab extends ComponentMetadata {

    label: string

    shortcut?: string

    /** When true this tab is the one selected when the strip first renders. */
    active?: boolean

    /** The URL segment that opens this tab (@Tab(key)); selecting it pushes a history entry. */
    routeKey?: string

    /** A count drawn on the tab (the rows of its eager @Subresource listings). */
    badge?: string

    /** info, success, warning or danger (the last two draw a warning sign: headerTones.ts). */
    tone?: string | null

    /** Declared `@Tab(load = ON_OPEN)`: the panel is drawn only once the tab has been shown. */
    lazy?: boolean

}