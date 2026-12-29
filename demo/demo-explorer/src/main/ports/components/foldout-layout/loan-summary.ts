// The overview stays in view under the loan title.
import { FoldoutLayout, Text, ui } from "@mateu-io/server";

@ui("loan-summary")
export class LoanSummary {
  component() {
    return new FoldoutLayout({
      headerTitle: "Loan 42",
      overview: new Text({ text: "On loan to Paris" }),
    });
  }
}
