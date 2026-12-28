# Summarize answers from all three steps.
from enum import Enum
from typing import Annotated
from mateu_ui.uidl import (
    PlainText, Required, Step, Wizard, title, ui, wizard_completion_action, wizard_progress,
)


class RoomType(Enum):
    SINGLE = "SINGLE"
    DOUBLE = "DOUBLE"
    SUITE = "SUITE"


@ui("cross-step-state")
@title("Room booking")
@wizard_progress("bar")
class BookingWizard(Wizard):
    name: Annotated[str, Step(1), Required()] = ''
    room: Annotated[RoomType, Step(2), Required()] = RoomType.DOUBLE
    nights: Annotated[int, Step(2), Required()] = 2
    breakfast: Annotated[bool, Step(3)] = False
    summary: Annotated[str, Step(4), PlainText()] = ''

    def step_title(self, n):
        return ["Guest", "Stay", "Extras", "Confirmation"][n - 1]

    @wizard_completion_action("Book", available_from_step=3)
    def book(self):
        self.summary = (f"{self.name}: {self.nights} nights in a {self.room.name.lower()} room"
                        + (", breakfast included." if self.breakfast else ", no breakfast."))
