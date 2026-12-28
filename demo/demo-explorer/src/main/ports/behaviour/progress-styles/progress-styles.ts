// Display the trip steps in a rail.
import { plainText, required, step, title, ui, Wizard, wizardCompletionAction, wizardProgress } from "@mateu-io/server";

@ui("progress-styles")
@title("Trip — guided-process rail")
@wizardProgress("rail")
export class RailTrip extends Wizard {
  @step(1) @required() destination = "Lisbon";
  @step(2) nights = 3;
  @step(3) travellers = 2;
  @step(4) @plainText() message = "";

  override stepTitle(n: number) { return ["Where", "When", "Who", "Booked"][n - 1]; }

  @wizardCompletionAction("Book", { availableFromStep: 3 })
  book() {
    this.message = "Trip booked.";
  }
}
