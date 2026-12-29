# Fields with the same tab name share a panel.
from typing import Annotated

from mateu_ui.uidl import Tab, title, ui


@ui("booking-tabs")
@title("Booking")
class BookingTabs:
    guest: Annotated[str, Tab("Stay")] = "Ada Lovelace"
    room: Annotated[str, Tab("Stay")] = "102"
    email: Annotated[str, Tab("Contact")] = "ada@example.com"
