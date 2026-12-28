// Summarize answers from all three steps.
import { plainText, required, step, title, ui, Wizard, wizardCompletionAction, wizardProgress, enumOf } from "@mateu-io/server";

enum RoomType { SINGLE = "SINGLE", DOUBLE = "DOUBLE", SUITE = "SUITE" }

@ui("cross-step-state")
@title("Room booking")
@wizardProgress("bar")
export class BookingWizard extends Wizard {
  @step(1) @required() name = "";
  @step(2) @required() @enumOf(RoomType) room = RoomType.DOUBLE;
  @step(2) @required() nights = 2;
  @step(3) breakfast = false;
  @step(4) @plainText() summary = "";

  override stepTitle(n: number) { return ["Guest", "Stay", "Extras", "Confirmation"][n - 1]; }

  @wizardCompletionAction("Book", { availableFromStep: 3 })
  book() {
    this.summary = this.name + ": " + this.nights + " nights in a " + this.room.toLowerCase() + " room"
      + (this.breakfast ? ", breakfast included." : ", no breakfast.");
  }
}
