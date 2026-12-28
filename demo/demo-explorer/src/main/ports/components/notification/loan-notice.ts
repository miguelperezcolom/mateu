// The notification gives a short update about a loan.
import { Notification, ui } from "@mateu-io/server";

@ui("loan-notice")
export class LoanNotice {
  component() {
    return new Notification({
      title: "Loan 42", text: "Approved",
    });
  }
}
