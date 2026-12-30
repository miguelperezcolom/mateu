// Submit an incomplete shipment to focus the first rejected field.
import { Message, button, pattern, required, title, ui } from "@mateu-io/server";

@ui("shipping-errors")
@title("Shipping")
export class ShippingForm {
  company = "Acme";
  @required() recipient = "";
  @required() @pattern("^[^@ ]+@[^@ ]+[.][^@ ]+$") email = "";
  @required() city = "";

  @button("Ship")
  ship() { return Message.success("Shipping to " + this.recipient + " in " + this.city); }
}
