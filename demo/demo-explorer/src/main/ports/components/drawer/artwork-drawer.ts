// The toolbar action opens a drawer.
import { Drawer, Text, title, toolbar, ui } from "@mateu-io/server";

@ui("artwork-drawer")
@title("Collection")
export class ArtworkDrawer {
  @toolbar("Show details")
  showDetails() {
    return new Drawer({
      headerTitle: "The Starry Night",
      content: new Text({ text: "Vincent van Gogh, June 1889." }),
    });
  }
}
