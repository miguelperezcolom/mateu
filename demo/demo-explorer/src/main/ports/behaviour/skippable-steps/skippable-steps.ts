// Reject admin and let the visitor skip interests.
import { plainText, required, step, title, ui, Wizard, wizardCompletionAction, wizardProgress, Message } from "@mateu-io/server";

@ui("skippable-steps")
@title("Sign up")
@wizardProgress("bar")
export class SignupWizard extends Wizard {
  @step(1) @required() userName = "";
  @step(2) @required() topics = "";
  @step(3) acceptTerms = true;
  @step(4) @plainText() message = "";

  override stepTitle(n: number) { return ["Account", "Interests", "Finish", "Welcome"][n - 1]; }
  override stepSkippable(n: number) { return n === 2; }
  override beforeStepNavigate(from: number) {
    if (from === 1 && this.userName.toLowerCase() === "admin") return Message.error("'admin' is reserved — pick another user name");
    return undefined;
  }

  @wizardCompletionAction("Create account", { availableFromStep: 3 })
  create() {
    this.message = "Welcome aboard!";
  }
}
