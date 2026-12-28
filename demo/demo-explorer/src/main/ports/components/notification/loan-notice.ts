// The loan status stays visible after the notification disappears.
import { HorizontalLayout, Notification, Text, ui } from "@mateu-io/server";

@ui("loan-notice")
export class LoanNotice {
  component() {
    return new HorizontalLayout({
      spacing: true,
      content: [
        new Text({ text: "Loan 42 · Approved" }),
        new Notification({ title: "Loan 42", text: "Approved" }),
      ],
    });
  }
}
