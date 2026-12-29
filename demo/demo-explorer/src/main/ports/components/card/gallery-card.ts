// The content slot holds the work on display.
import { Card, Text, ui } from "@mateu-io/server";

@ui("gallery-card")
export class GalleryCard {
  component() {
    return new Card({
      content: new Text({ text: "Sunflowers — Room 12" }),
    });
  }
}
