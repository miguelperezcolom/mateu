// Show a custom busy label while saving and keep Ping available.
import { Message, actionOptions, button, title, ui } from "@mateu-io/server";

const wait = (s: number) => new Promise(resolve => setTimeout(resolve, Math.min(30, s) * 1000));

@ui("busy-buttons")
@title("Busy buttons")
export class BusyButtons {
  delaySeconds = 3;
  notes = "";

  @button("Save") @actionOptions({ busyLabel: "Saving…" })
  async save() {
    await wait(this.delaySeconds);
    return new Message("Saved");
  }
  @button("Publish")
  async publish() {
    await wait(this.delaySeconds);
    return new Message("Published");
  }
  @button("Ping")
  ping() { return new Message("Pong — the screen stayed usable"); }
}
