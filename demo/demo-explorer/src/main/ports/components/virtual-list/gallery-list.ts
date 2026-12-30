// A virtual list takes a page of components.
import { VirtualList, Text, ui } from "@mateu-io/server";

@ui("gallery-list")
export class GalleryList {
  component() {
    return new VirtualList({
      page: {
        content: [new Text({ text: "Sunflowers" }), new Text({ text: "Water Lilies" })],
        totalElements: 2,
      },
      style: "height: 12rem;",
    });
  }
}
