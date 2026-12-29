# The Python twin (mateu-ui): fields are the form; markers put some of them in its header.
from typing import Annotated

from mateu_ui.uidl import (
    HeaderBadge, Message, Timestamp, form_layout, kpi, overline, subtitle, title, toolbar, ui,
)


@ui("booking")
@overline("Reservations")
@title("Booking HB-20431")
@subtitle("Lucía Fernández · 3 nights · Deluxe sea view")
@form_layout(columns=2)
class BookingPage:
    updated: Annotated[str, Timestamp("Last updated")] = "8 Nov 2026, 10:42"

    status: Annotated[str, HeaderBadge(color="success")] = "Confirmed"
    payment: Annotated[str, HeaderBadge(color="contrast")] = "Prepaid"

    arrival: Annotated[str, kpi("Arrival")] = "14 Nov 2026"
    total: Annotated[str, kpi("Total")] = "€ 1,284.00"

    guest: str = "Lucía Fernández"
    adults: int = 2

    @toolbar(button_style="primary")
    def send_confirmation(self) -> Message:
        return Message.success("Confirmation sent to lucia.fernandez@example.com")
