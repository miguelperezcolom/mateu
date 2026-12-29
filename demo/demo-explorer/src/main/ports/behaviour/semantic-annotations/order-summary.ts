// Apply the labels, formatting and action shortcut used by the order summary.
import { Message, help, label, money, required, shortcut, title, toolbar, ui } from "@mateu-io/server";

@ui("order-summary")
@title("Order summary")
export class OrderSummary {
  @required() reference = "ORD-0042";
  @money() @label("Total amount") @help("Taxes included") total = 1499.9;

  @toolbar("Save") @shortcut("ctrl+alt+s")
  save() { return Message.success(`Saved ${this.reference} for ${this.total}`); }
}
