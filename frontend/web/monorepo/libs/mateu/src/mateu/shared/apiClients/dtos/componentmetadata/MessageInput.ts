import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";

export default interface MessageInput extends ComponentMetadata {
    actionId?: string
    placeholder?: string
    attachments?: boolean
    busy?: boolean
    stopActionId?: string
}
