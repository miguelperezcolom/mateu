import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata"
import Component from "@mateu/shared/apiClients/dtos/Component"

/** Something about some lines, drawn under the last one of them. */
export interface CodeNote {
    line: number
    /** The last line; none: `line`. */
    endLine?: number
    /** In a difference, the text it numbers; none: the new one. */
    side?: 'before' | 'after'
    /** None: the lines are only marked. */
    content?: Component
}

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
    /** The action a line's number runs, with `_line`, `_endLine` (and `_side` in a diff). */
    lineActionId?: string
    /** A difference in two columns, when there is room for them. */
    sideBySide?: boolean
    notes?: CodeNote[]
}
