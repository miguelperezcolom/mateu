# Display the trip steps in a rail.
from typing import Annotated
from mateu_ui.uidl import (
    PlainText, Required, Step, Wizard, title, ui, wizard_completion_action, wizard_progress,
)


@ui("progress-styles")
@title("Trip — guided-process rail")
@wizard_progress("rail")
class RailTrip(Wizard):
    destination: Annotated[str, Step(1), Required()] = 'Lisbon'
    nights: Annotated[int, Step(2)] = 3
    travellers: Annotated[int, Step(3)] = 2
    message: Annotated[str, Step(4), PlainText()] = ''

    def step_title(self, n):
        return ["Where", "When", "Who", "Booked"][n - 1]

    @wizard_completion_action("Book", available_from_step=3)
    def book(self):
        self.message = "Trip booked."
