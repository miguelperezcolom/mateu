# Save the whole customer or clear and validate the inline billing address.
from typing import Annotated
from mateu_ui.uidl import Inline, Message, Section, button, title, toolbar, ui


class Contact:
    email: str = "ada@example.com"
    phone: str = "+34 600 000 000"


class Address:
    street: str = "1 Analytical St."
    city: str = "London"

    @toolbar()
    def validate(self):
        return Message.success(f"Address of {self.city} validated")

    @button()
    def clear(self):
        self.street = self.city = ""
        return self


@ui("nested-forms")
@title("Customer")
class CustomerForm:
    name: Annotated[str, Section("Customer")] = "Ada Lovelace"
    contact: Contact = Contact()
    billing: Annotated[Address, Section("Billing address"), Inline()] = Address()

    @button()
    def save(self):
        return Message.success(f"{self.name} · {self.contact.email} · {self.billing.city}")
