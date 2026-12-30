// Import artworks with a required title, an artist and a year.
import { ImportWizard, required, title, ui } from "@mateu-io/server";

class Artwork {
  @required() title = "";
  artist = "";
  year = 0;
}
const imported: Artwork[] = [];

@ui("import-wizard")
@title("Import artworks")
export class ArtworkImport extends ImportWizard<Artwork> {
  rowClass() { return Artwork; }
  importRows(rows: Artwork[]) { imported.push(...rows); }
}
