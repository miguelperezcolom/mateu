// Issue an invoice for the selected billing account.
import { action, Button, FormField, Message, Text, title, ui, VerticalLayout } from "@mateu-io/server";

@ui("component-adapters")
@title("Billing")
export class BillingPage {
  number = "INV-2026-0042";
  customer = "Bodegas Riojanas S.A.";
  lines = 12;
  total = 1450.75;

  component() {
    return new VerticalLayout({ content: [
      new Text({ text: "ACC-7781 · Bodegas Riojanas" }),
      new FormField({ fieldId: "number", label: "Number" }),
      new FormField({ fieldId: "customer", label: "Customer" }),
      new FormField({ fieldId: "lines", label: "Lines", dataType: "integer" }),
      new FormField({ fieldId: "total", label: "Total (€)", dataType: "number" }),
      new Button({ label: "Issue invoice", actionId: "issue" }),
    ] });
  }

  @action()
  issue() {
    return Message.success(`Issued ${this.number} to ${this.customer} · ${this.lines} lines · ${this.total}`);
  }
}
