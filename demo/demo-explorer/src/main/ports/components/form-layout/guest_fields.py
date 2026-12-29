# Two columns keep the guest and room side by side.
from mateu_ui.uidl import form_layout, title, ui


@ui("guest-fields")
@title("Registration")
@form_layout(columns=2)
class GuestFields:
    guest: str = "Ada Lovelace"
    room: str = "102"
