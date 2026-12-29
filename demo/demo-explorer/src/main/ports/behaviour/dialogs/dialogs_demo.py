# Open a dialog, confirm a destructive action and choose whether to publish.
from typing import Annotated
from mateu_ui.uidl.components import Dialog, ConfirmDialog, Text
from mateu_ui.uidl import Message, MessageVariant, Hidden, PlainText, action, action_options, button, title, ui


@ui("ask-user")
@title("Ask the user")
class DialogsDemo:
    last_answer: Annotated[str, PlainText()] = 'nothing yet'

    @button("Open dialog")
    def open_dialog(self) -> Dialog:
        return Dialog(header_title="Opening hours", width="24rem", close_button_on_header=True,
                      content=Text(text="Monday to Friday, 9:00 – 18:00. Closed on public holidays."))

    @button("Empty trash")
    @action_options(confirmation_required=True, confirmation_title="Empty the trash",
                    confirmation_message="Everything in the trash is deleted for good.",
                    confirmation_text="Empty it", confirmation_denial_text="Keep it")
    def empty_trash(self) -> Message:
        return Message("The trash is empty", MessageVariant.SUCCESS)

    @button("Publish")
    def publish(self):
        self.ask = True
        return self

    ask: Annotated[bool, Hidden()] = False
    choice: ConfirmDialog = ConfirmDialog(opened_condition="state.ask",
                             header="Publish the article?", content=Text(text="Publish now, or keep it as a draft."),
                             can_cancel=True, can_reject=True, confirm_text="Publish", reject_text="Keep as draft",
                             confirm_action_id="published", reject_action_id="keptAsDraft")

    @action
    def published(self):
        self.ask = False
        self.last_answer = "published"
        return self

    @action
    def kept_as_draft(self):
        self.ask = False
        self.last_answer = "kept as draft"
        return self
