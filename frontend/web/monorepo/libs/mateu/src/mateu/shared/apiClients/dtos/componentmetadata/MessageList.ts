import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";
import MessageInput from "@mateu/shared/apiClients/dtos/componentmetadata/MessageInput";
import MessageListItem from "@mateu/shared/apiClients/dtos/componentmetadata/MessageListItem";

export default interface MessageList extends ComponentMetadata {
    items: MessageListItem[]
    /** With it the list is a whole conversation: it scrolls inside, with the input at the bottom. */
    input?: MessageInput
    emptyText?: string
}
