// Each message pairs a visitor name with the text they wrote.
import { MessageList, ui } from "@mateu-io/server";

@ui("visitor-messages")
export class VisitorMessages {
  component() {
    return new MessageList({
      items: [
        { text: "Wonderful tour!", userName: "Ada" },
        { text: "Thank you!", userName: "Sam" },
      ],
    });
  }
}
