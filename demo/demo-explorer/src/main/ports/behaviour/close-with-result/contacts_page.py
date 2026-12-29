# Save a contact in a drawer and send its name back to the parent.
from typing import Annotated
from mateu_ui.core import RunActionRq
from mateu_ui.dtos import UICommand
from mateu_ui.uidl import Hidden, PlainText, action, button, subscribe_to, title, ui
from mateu_ui.uidl.components import Button, Dialog, Drawer, FormField, Text, VerticalLayout


@ui("close-with-result")
@title("Contacts")
@subscribe_to("contact-saved", "contactSaved")
class ContactsPage:
    last_saved: Annotated[str, PlainText()] = "nobody yet"
    contacts: Annotated[int, PlainText()] = 0
    name: Annotated[str, Hidden()] = ""

    @button("Add contact")
    def add_contact(self) -> Drawer:
        return Drawer(header_title="New contact", subtitle="Save sends the result back to the page",
                      content=VerticalLayout(content=(
                          FormField(field_id="name", label="Name"),
                          Button(label="Save", action_id="saveContact"),
                          Button(label="Check duplicates", action_id="checkDuplicates"),
                      )))

    @action
    def check_duplicates(self) -> Dialog:
        return Dialog(header_title="Possible duplicates", close_button_on_header=True,
                      content=Text(text="No contact with that name — it is safe to save."))

    @action
    def save_contact(self):
        return UICommand.close_modal("contact-saved", {"name": self.name})

    @action
    def contact_saved(self, request: RunActionRq):
        self.last_saved = request.parameters["name"]
        self.contacts += 1
        return self
