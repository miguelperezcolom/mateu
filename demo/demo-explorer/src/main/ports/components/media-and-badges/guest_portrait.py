# The avatar appears in the page header.
from typing import Annotated

from mateu_ui.uidl import Avatar, title, ui
from mateu_ui.uidl import components as fluent


@ui("guest-portrait")
@title("Guest")
class GuestPortrait:
    avatar: Annotated[fluent.Avatar, Avatar()] = fluent.Avatar(name="Ada Lovelace")
    room: str = "102"
