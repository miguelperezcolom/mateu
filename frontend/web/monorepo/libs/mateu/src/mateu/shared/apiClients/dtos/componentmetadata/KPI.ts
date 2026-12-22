import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";

export default interface KPI extends ComponentMetadata {

    title: string
    text: string
    style: string
    /** info, success, warning or danger; none by default. */
    tone?: string | null
    /** `date`, `dateTime`, `time` or `money`: the text is a plain value to write in the UI's locale. */
    dataType?: string | null
    /** An amount's own locale; none = the UI's. */
    locale?: string | null
    /** A hoisted EntityHeader fact's action (see Fact): an icon-only button after the text. */
    actionId?: string
    icon?: string
    actionLabel?: string
    parameters?: Record<string, unknown>

}
