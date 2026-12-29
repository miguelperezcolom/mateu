// Expose two toolbar actions and two form buttons with one shortcut.
import { Message, button, shortcut, title, toolbar, ui } from "@mateu-io/server";

@ui("order-actions")
@title("Order 1042")
export class OrderActions {
  customer = "Acme";

  @toolbar()
  refresh() { return new Message("Refreshed from the toolbar"); }

  @toolbar({ label: "Ship order", buttonStyle: "primary" })
  ship() { return new Message("Shipped"); }

  @button()
  printInvoice() { return new Message("Invoice printed (a form button)"); }

  @button() @shortcut("ctrl+alt+r")
  recalculate() { return new Message("Recalculated"); }
}
