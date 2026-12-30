# Read live field values in a section caption, field label and action.
from typing import Annotated
from mateu_ui.uidl import Label, Message, MessageVariant, Section, button, title, ui


@ui("room-rate")
@title("Room rate")
class RoomRate:
    guest: Annotated[str, Section("Rate for ${state.guest || 'a guest'}")] = 'Ada'
    currency: str = 'EUR'
    price: Annotated[float, Section("Stay"), Label("Price per night (${state.currency})")] = 120.0
    nights: int = 3

    @button("Charge ${state.nights} nights")
    def charge(self) -> Message:
        return Message(f"{self.guest} pays {self.price * self.nights:g} {self.currency}", MessageVariant.SUCCESS)
