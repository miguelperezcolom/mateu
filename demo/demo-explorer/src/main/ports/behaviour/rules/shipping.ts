// Show company fields and enable the gift message only when needed.
import { Message, hidden, rule, title, ui } from "@mateu-io/server";

@ui("shipping")
@title("Shipping")
@rule("true", "SetDataValue", { fieldName: "giftMessage", fieldAttribute: "disabled", expression: "!state.giftWrap" })
@rule("true", "SetDataValue", { fieldName: "vatNumber", fieldAttribute: "required", expression: "!!state.company" })
export class ShippingForm {
  company = false;
  @hidden("!state.company") companyName = "";
  @hidden("!state.company") vatNumber = "";
  giftWrap = false;
  giftMessage = "";
}
