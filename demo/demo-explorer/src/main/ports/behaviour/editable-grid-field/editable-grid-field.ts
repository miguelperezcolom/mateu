// Edit the line items and recalculate the quote total.
import { button, inlineEditing, listOf, readOnly, title, ui } from "@mateu-io/server";

class Line {
  concept = "";
  quantity = 0;
  price = 0;
}

@ui("editable-grid-field")
@title("Quote")
export class QuoteForm {
  customer = "Acme";
  @listOf(Line) @inlineEditing()
  lines = [
    { concept: "Consulting", quantity: 2, price: 450 },
    { concept: "Travel", quantity: 1, price: 120 },
  ];
  @readOnly() total = 1020;

  @button("Recalculate")
  recalculate() {
    this.total = this.lines.reduce((sum, line) => sum + line.quantity * line.price, 0);
    return this;
  }
}
