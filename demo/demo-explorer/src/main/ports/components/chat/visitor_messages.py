# Each message pairs a visitor name with the text they wrote.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import MessageList, MessageListItem


@ui("visitor-messages")
class VisitorMessages(ComponentTreeSupplier):
    def component(self):
        return MessageList(
            items=(
                MessageListItem(text="Wonderful tour!", user_name="Ada"),
                MessageListItem(text="Thank you!", user_name="Sam"),
            ),
        )
