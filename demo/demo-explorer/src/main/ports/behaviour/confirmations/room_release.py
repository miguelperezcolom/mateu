# Only release the room after explicit confirmation.
from mateu_ui.uidl import Message, MessageVariant, action_options, button, title, ui


@ui("confirmations")
@title("Room 214")
class RoomRelease:
    guest: str = "Ada Lovelace"

    @button("Release room")
    @action_options(
        confirmation_required=True, confirmation_title="Release room 214?",
        confirmation_message="Ada Lovelace's booking loses the room. This cannot be undone.",
        confirmation_text="Release it", confirmation_denial_text="Keep it",
    )
    def release(self):
        return Message("Room 214 released", MessageVariant.WARNING)
