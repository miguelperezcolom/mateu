// The action changes one number and refreshes the page.
import { title, toolbar, ui } from "@mateu-io/server";

@ui("guest-count")
@title("Visitors")
export class GuestCount {
  count = 0;

  @toolbar()
  arrive() {
    this.count++;
    return this;
  }
}
