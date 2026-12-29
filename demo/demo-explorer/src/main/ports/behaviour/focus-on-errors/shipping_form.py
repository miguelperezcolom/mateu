# Submit an incomplete shipment to focus the first rejected field.
from typing import Annotated
from mateu_ui.uidl import Message, MessageVariant, Pattern, Required, button, title, ui


@ui("shipping-errors")
@title("Shipping")
class ShippingForm:
    company: str = 'Acme'
    recipient: Annotated[str, Required()] = ''
    email: Annotated[str, Required(), Pattern("^[^@ ]+@[^@ ]+[.][^@ ]+$")] = ''
    city: Annotated[str, Required()] = ''

    @button("Ship")
    def ship(self) -> Message:
        return Message(f"Shipping to {self.recipient} in {self.city}", MessageVariant.SUCCESS)
