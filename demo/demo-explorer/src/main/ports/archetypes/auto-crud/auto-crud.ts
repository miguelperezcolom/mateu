// Find and edit artworks in the in-memory collection.
import { Crud, required, title, ui } from "@mateu-io/server";

class Artwork {
  id = "";
  @required() title = "";
  artist = "";
  classification = "";
  year = 0;
}

const rows = [
  Object.assign(new Artwork(), { id: "a1", title: "Water Lilies", artist: "Claude Monet", classification: "PAINTING", year: 1906 }),
  Object.assign(new Artwork(), { id: "a2", title: "The Great Wave", artist: "Katsushika Hokusai", classification: "PRINT", year: 1831 }),
  Object.assign(new Artwork(), { id: "a3", title: "The Thinker", artist: "Auguste Rodin", classification: "SCULPTURE", year: 1904 }),
  Object.assign(new Artwork(), { id: "a4", title: "Melencolia I", artist: "Albrecht Dürer", classification: "PRINT", year: 1514 }),
];

@ui("auto-crud")
@title("Artworks")
export class ArtworkCrud extends Crud(Artwork) {
  override display() { return { delete: "off" as const }; }
  override canDelete() { return false; }
  fetch(search: string) { return rows.filter(a => a.title.toLowerCase().includes(search.toLowerCase())); }
  get(id: string) { return rows.find(a => a.id === id); }
  save(artwork: Artwork) {
    if (!artwork.id) artwork.id = crypto.randomUUID();
    const i = rows.findIndex(a => a.id === artwork.id);
    if (i < 0) rows.push(artwork);
    else rows[i] = artwork;
  }
  delete(id: string) {
    const i = rows.findIndex(a => a.id === id);
    if (i >= 0) rows.splice(i, 1);
  }
}
