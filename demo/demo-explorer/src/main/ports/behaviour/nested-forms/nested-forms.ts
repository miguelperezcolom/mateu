// Save the whole customer or clear and validate the inline billing address.
import { button, inline, Message, section, title, toolbar, ui } from "@mateu-io/server";

class Contact {
  email = "ada@example.com";
  phone = "+34 600 000 000";
}

class Address {
  street = "1 Analytical St.";
  city = "London";

  @toolbar() validate() { return Message.success("Address of " + this.city + " validated"); }
  @button() clear() { this.street = this.city = ""; return this; }
}

@ui("nested-forms")
@title("Customer")
export class CustomerForm {
  @section("Customer") name = "Ada Lovelace";
  contact = new Contact();
  @section("Billing address") @inline() billing = new Address();

  @button()
  save() { return Message.success([this.name, this.contact.email, this.billing.city].join(" · ")); }
}
