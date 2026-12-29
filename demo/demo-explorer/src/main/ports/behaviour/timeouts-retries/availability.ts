// The first availability call exceeds the timeout and the retry succeeds.
import { Message, actionOptions, button, title, ui } from "@mateu-io/server";

let calls = 0;

@ui("availability")
@title("Availability")
export class AvailabilityCheck {
  @button("Slow check") @actionOptions({ timeoutMillis: 1500 })
  async slowCheck() {
    await new Promise(resolve => setTimeout(resolve, 4000));
    return new Message("You will not see this");
  }
  @button("Flaky check") @actionOptions({ timeoutMillis: 1500, idempotent: true })
  async flakyCheck() {
    const n = ++calls;
    if (n % 2) await new Promise(resolve => setTimeout(resolve, 3000));
    return new Message(`Room 214 is available (call #${n})`);
  }
}
