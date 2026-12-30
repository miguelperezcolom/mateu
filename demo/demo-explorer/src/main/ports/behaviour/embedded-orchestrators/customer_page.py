# Edit the shipping address independently of the read-only customer details.
from dataclasses import dataclass, replace
from typing import Annotated
from mateu_ui.uidl import AutoEditableView, Inline, PlainText, Section, title, ui


@dataclass
class Address:
    street: str = "1 Navy Yard"
    city: str = "Arlington"
    postal_code: str = "22202"


stored = Address()


@ui("x/behaviour/embedded-orchestrators/address")
class ShippingAddressView(AutoEditableView[Address]):
    def load(self) -> Address:
        return replace(stored)

    def persist(self, address: Address):
        global stored
        stored = replace(address)


@ui("embedded-orchestrators")
@title("Customer")
class CustomerPage:
    name: Annotated[str, Section("Customer"), PlainText()] = "Grace Hopper"
    customer_since: Annotated[str, PlainText()] = "2019"
    address: Annotated[ShippingAddressView, Section("Shipping address"), Inline()] = ShippingAddressView()
