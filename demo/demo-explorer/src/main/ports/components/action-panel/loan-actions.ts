// The panel groups actions for a single loan.
import { action, Message, ActionPanel, ui } from "@mateu-io/server";

@ui("loan-actions")
export class LoanActions {
  component() {
    return new ActionPanel({
      label: "Loan actions",
      categories: [{ title: "Loans", actions: [{ label: "Check status", actionId: "checkStatus" }] }],
    });
  }

  @action()
  checkStatus() {
    return new Message("Approved");
  }
}
