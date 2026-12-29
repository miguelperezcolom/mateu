// The embedded form keeps its own guest field.
import { EmbeddedView, ui } from "@mateu-io/server";

class Guest {
  name = "Ada";
}

@ui("gallery-host")
export class GalleryHost {
  component() {
    return new EmbeddedView(new Guest());
  }
}
