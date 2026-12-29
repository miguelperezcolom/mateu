// Run five steps and report completion.
import { actionOptions, button, LongTask, Message, title, ui } from "@mateu-io/server";

const inbox = ["Welcome — This is the demo inbox"];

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
        inbox.unshift("Index rebuilt — 5 shards");
      });
  }

  @button("Export in the background")
  @actionOptions({ background: true })
  exportInTheBackground() {
    setTimeout(() => inbox.unshift("Export ready — Your export finished in the background"), 3000);
    return new Message("Export started — you will find it in the inbox in a few seconds");
  }

  @button("Inbox")
  notificationsList() { return new Message(inbox.join("\n")); }
}
