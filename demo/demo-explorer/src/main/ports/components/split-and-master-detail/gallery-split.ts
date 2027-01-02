// The work appears beside its gallery.
import { SplitLayout, Text, ui } from "@mateu-io/server";

@ui("gallery-split")
export class GallerySplit {
  component() {
    return new SplitLayout({
      master: new Text({ text: "Gallery 1" }),
      detail: new Text({ text: "Sunflowers" }),
    });
  }
}
