// Only the subtotal is editable.
import { Message, button, money, plainText, title, ui } from "@mateu-io/server";

@ui("invoice")
@title("Invoice")
export class InvoiceTotals {
  @money() subtotal = 12450.5;
  @money() @plainText() creditLimit = 250000;

  @button()
  show() { return new Message("Subtotal (as the server sees it): " + this.subtotal); }
}
