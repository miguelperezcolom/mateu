// Insurance applies to international loans only.
import { enumOf, Message, required, step, title, ui, Wizard, wizardCompletionAction, wizardProgress } from "@mateu-io/server";

enum Scope { NATIONAL = "NATIONAL", INTERNATIONAL = "INTERNATIONAL" }

@ui("wizard")
@title("Request a loan")
@wizardProgress("rail")
export class LoanRequestWizard extends Wizard {
  @step(1) @required() artwork = "Water Lilies";
  @step(1) @enumOf(Scope) scope = Scope.NATIONAL;
  @step(2) @required() institution = "";
  @step(2) contactEmail = "";
  @step(3) @required() insurer = "";
  @step(3) policyNumber = "";
  @step(4) notes = "";
  @step(5) result = "";

  override stepTitle(n: number) {
    return ["Artwork", "Borrower", "Insurance", "Notes", "Done"][n - 1];
  }

  override stepApplies(n: number) {
    return n !== 3 || this.scope === Scope.INTERNATIONAL;
  }

  override stepSkippable(n: number) { return n === 4; }

  override beforeStepNavigate(from: number) {
    if (from === 2 && this.institution.toLowerCase().includes("blocked"))
      return Message.error("That institution is not on the lenders' register");
    return undefined;
  }

  @wizardCompletionAction("Send request", { availableFromStep: 4 })
  send() {
    this.result = `Request sent: “${this.artwork}” to ${this.institution}.`;
  }
}
