// Capture trip costs and review an expense claim before sending it.
import { plainText, required, step, title, ui, Wizard, wizardCompletionAction } from "@mateu-io/server";

@ui("drafts")
@title("Expense claim")
export class ClaimWizard extends Wizard {
  @step(1) @required() purpose = "";
  @step(2) hotel = 0;
  @step(2) travel = 0;
  @step(3) comments = "";
  @step(4) @plainText() message = "";

  override stepTitle(n: number) { return ["Trip", "Costs", "Review", "Sent"][n - 1]; }

  @wizardCompletionAction("Send claim", { availableFromStep: 3 })
  send() { this.message = "Claim sent."; }
}
