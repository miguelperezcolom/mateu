// Two flexible tracks share the available space.
import { ResponsiveGrid, Text, ui } from "@mateu-io/server";

@ui("gallery-columns")
export class GalleryColumns {
  component() {
    return new ResponsiveGrid({
      columns: ["1fr", "1fr"],
      gap: "1rem",
      content: [new Text({ text: "Paintings" }), new Text({ text: "Sculpture" })],
    });
  }
}
