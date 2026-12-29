# The field holds the message and its marker sets the tone.
from typing import Annotated

from mateu_ui.uidl import Notice, title, ui


@ui("desk-notices")
@title("Front desk")
class DeskNotices:
    arrivals: Annotated[str, Notice(theme="info")] = "42 arrivals today"
    rooms: Annotated[str, Notice(theme="warning")] = "3 rooms need cleaning"
