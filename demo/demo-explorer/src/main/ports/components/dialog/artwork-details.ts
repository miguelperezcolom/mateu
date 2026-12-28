// The toolbar action opens a dialog with its own close button.
import { Dialog, Text, title, toolbar, ui } from "@mateu-io/server";

@ui("artwork-details")
@title("Collection")
export class ArtworkDetails {
  @toolbar("Show details")
  showDetails() {
    return new Dialog({
      headerTitle: "The Starry Night",
      content: new Text({ text: "Vincent van Gogh, June 1889." }),
      closeButtonOnHeader: true,
    });
  }
}
