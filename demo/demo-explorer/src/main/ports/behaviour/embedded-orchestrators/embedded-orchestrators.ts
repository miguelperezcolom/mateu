// Edit the shipping address independently of the read-only customer details.
import { AutoEditableView, inline, plainText, section, title, ui } from "@mateu-io/server";

class Address {
  street = "1 Navy Yard";
  city = "Arlington";
  postalCode = "22202";
}

let stored = new Address();

@ui("x/behaviour/embedded-orchestrators/address")
export class ShippingAddressView extends AutoEditableView<Address> {
  load() { return Object.assign(new Address(), stored); }
  persist(address: Address) { stored = Object.assign(new Address(), address); }
}

@ui("embedded-orchestrators")
@title("Customer")
export class CustomerPage {
  @section("Customer") @plainText() name = "Grace Hopper";
  @plainText() customerSince = "2019";
  @section("Shipping address") @inline() address = new ShippingAddressView();
}
