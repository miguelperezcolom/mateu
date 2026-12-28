# Ask for an address only for home delivery.
from enum import Enum
from typing import Annotated
from mateu_ui.uidl import (
    PlainText, Required, Step, Wizard, title, ui, wizard_completion_action, wizard_progress,
)


class DeliveryMethod(Enum):
    PICKUP_IN_STORE = "PICKUP_IN_STORE"
    HOME_DELIVERY = "HOME_DELIVERY"


@ui("branching")
@title("Delivery")
@wizard_progress("bar")
class DeliveryWizard(Wizard):
    method: Annotated[DeliveryMethod, Step(1), Required()] = DeliveryMethod.PICKUP_IN_STORE
    street: Annotated[str, Step(2), Required()] = ''
    city: Annotated[str, Step(2), Required()] = ''
    notes: Annotated[str, Step(3)] = ''
    message: Annotated[str, Step(4), PlainText()] = ''

    def step_title(self, n):
        return ["How", "Address", "Confirm", "Done"][n - 1]

    def step_applies(self, n):
        return n != 2 or self.method == DeliveryMethod.HOME_DELIVERY

    @wizard_completion_action("Place order", available_from_step=3)
    def place_order(self):
        self.message = (f"Order placed — shipping to {self.street}, {self.city}."
                        if self.method == DeliveryMethod.HOME_DELIVERY else "Order placed — pick it up in store.")
