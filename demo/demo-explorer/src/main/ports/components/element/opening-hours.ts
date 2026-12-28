// A standard HTML tag displays plain text.
import { Element, ui } from "@mateu-io/server";

@ui("opening-hours")
export class OpeningHours {
  component() {
    return new Element({
      name: "strong", content: "Open until 18:00",
    });
  }
}
