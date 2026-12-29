// Run five steps and report completion.
import { button, LongTask, title, ui } from "@mateu-io/server";

@ui("long-tasks")
@title("Nightly rate update")
export class NightlyRateUpdate {
  @button("Update 5 rate plans")
  update() {
    return LongTask.create("Updating rate plans")
      .withProgressBar()
      .done("Rates updated", "All 5 rate plans were recalculated")
      .run(async function* (progress) {
        for (let i = 1; i <= 5; i++) {
          await new Promise(resolve => setTimeout(resolve, 600));
          yield progress.step("Rate plan " + i + " of 5", { done: i, total: 5 });
        }
      });
  }
}
