# Search by guest name and keep only the guest id in the booking.
from typing import Annotated
from mateu_ui.uidl import Lookup, LookupLabelSupplier, Message, button, title, ui
from mateu_ui.dtos import Option

GUESTS = {
    "g1": "Ada Lovelace", "g2": "Alan Turing", "g3": "Grace Hopper",
    "g4": "Margaret Hamilton", "g5": "Linus Torvalds",
}


@ui("stereotype-lookup")
@title("Booking")
class BookingForm(LookupLabelSupplier):
    guest_id: Annotated[str, Lookup()] = "g2"

    def options(self, field_name):
        return [Option(value=k, label=v) for k, v in GUESTS.items()]

    def label(self, field_name, id):
        return GUESTS.get(id)

    @button()
    def book(self):
        return Message("Booking for guest id " + self.guest_id)
