// Compare a slow save, a retried read and a timed-out write.
import { Message, actionOptions, button, help, title, ui } from "@mateu-io/server";

let saves = 0, reads = 0;
const wait = (s: number) => new Promise(resolve => setTimeout(resolve, s * 1000));

@ui("slow-actions")
@title("A slow, unreliable backend")
export class SlowActions {
  @help("How long 'Slow save' takes on the server") delaySeconds = 3;

  @button("Slow save")
  async slowSave() {
    await wait(Math.min(30, this.delaySeconds));
    return Message.success(`Saved — the server received ${++saves} save(s) so far`);
  }

  @button("Flaky read") @actionOptions({ timeoutMillis: 1500, idempotent: true })
  async flakyRead() {
    const call = ++reads;
    if (call % 2) await wait(4);
    return Message.success(`Read OK on server call #${call} (the timed-out attempt was retried)`);
  }

  @button("Write that times out") @actionOptions({ timeoutMillis: 1500 })
  async writeThatTimesOut() {
    await wait(4);
    return Message.success("Finally saved");
  }
}
