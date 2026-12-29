// Open a dialog, confirm a destructive action and choose whether to publish.
import { ConfirmDialog, Dialog, Message, Text, action, actionOptions, button, plainText, title, ui } from "@mateu-io/server";

@ui("ask-user")
@title("Ask the user")
export class DialogsDemo {
  @plainText() lastAnswer = "nothing yet";

  @button("Open dialog")
  openDialog() {
    return new Dialog({ headerTitle: "Opening hours", width: "24rem", closeButtonOnHeader: true,
      content: new Text({ text: "Monday to Friday, 9:00 – 18:00. Closed on public holidays." }) });
  }

  @button("Empty trash")
  @actionOptions({ confirmationRequired: true, confirmationTitle: "Empty the trash",
    confirmationMessage: "Everything in the trash is deleted for good.",
    confirmationText: "Empty it", confirmationDenialText: "Keep it" })
  emptyTrash() { return Message.success("The trash is empty"); }

  @button("Publish")
  publish() {
    return new ConfirmDialog({ header: "Publish the article?",
      content: new Text({ text: "Publish now, or keep it as a draft." }),
      canCancel: true, canReject: true, confirmText: "Publish", rejectText: "Keep as draft",
      confirmActionId: "published", rejectActionId: "keptAsDraft" });
  }
  @action() published() { this.lastAnswer = "published"; return this; }
  @action() keptAsDraft() { this.lastAnswer = "kept as draft"; return this; }
}
