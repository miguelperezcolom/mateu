// Run five steps and report completion.
import { button, LongTask, title, ui } from "@mateu-io/server";

@ui("inbox-and-tasks")
@title("Jobs")
export class Jobs {
  @button("Rebuild index")
  rebuildIndex() {
    return LongTask.create("Rebuilding the search index…")
      .withProgressBar()
      .done("Done", "The index was rebuilt")
      .run(async function* (progress) {
        for (let i = 1; i <= 5; i++) {
          await new Promise(resolve => setTimeout(resolve, 700));
          yield progress.step("Shard " + i + " of 5", { done: i, total: 5 });
        }
      });
  }
}
