import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata"

/** A piece of code, or what changed from one version of it to another. */
export default interface Code extends ComponentMetadata {
    code: string
    language?: string
    fileName?: string
    /** The text `code` replaces: the difference is shown. */
    before?: string
    lineNumbers?: boolean
    firstLine?: number
    wrapLines?: boolean
    /** The action a line's number runs, with `_line` (and `_side` in a diff). */
    lineActionId?: string
}
