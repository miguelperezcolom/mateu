// Each column reads the matching key from every row.
import { Grid, GridColumn, ui } from "@mateu-io/server";

@ui("gallery-grid")
export class GalleryGrid {
  component() {
    return new Grid({
      content: [
        new GridColumn({ id: "title", label: "Title" }),
        new GridColumn({ id: "room", label: "Room" }),
      ],
      page: {
        content: [
          { title: "Sunflowers", room: "Room 12" },
          { title: "Water Lilies", room: "Room 14" },
        ],
        totalElements: 2,
      },
    });
  }
}
