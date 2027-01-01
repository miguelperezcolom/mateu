import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";

export default interface MessageInput extends ComponentMetadata {
    actionId?: string
    /** What the box is given to start from. */
    text?: string
    placeholder?: string
    attachments?: boolean
    busy?: boolean
    stopActionId?: string
}
