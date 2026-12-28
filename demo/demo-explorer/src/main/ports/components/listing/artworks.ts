// The TypeScript twin (@mateu-io/server): the row's fields are the columns; options add features.
import { Listing, pageSize, type SearchRequest, status, title, ui } from "@mateu-io/server";

export class Artwork {
  title = "";
  artist = "";
  year = 0;
  @status({ "On display": "SUCCESS", "On loan": "INFO", "In conservation": "WARNING" }) status = "";
}

export class ArtworkFilters { artist = ""; }

const row = (title: string, artist: string, year: number, status: string) =>
  Object.assign(new Artwork(), { title, artist, year, status });

const ROWS = [
  row("The Starry Night", "Vincent van Gogh", 1889, "On display"),
  row("Sunflowers", "Vincent van Gogh", 1888, "On loan"),
  row("Las Meninas", "Diego Velázquez", 1656, "On display"),
  row("The Kiss", "Gustav Klimt", 1908, "In conservation"),
  row("Water Lilies", "Claude Monet", 1916, "On display"),
  row("Girl with a Pearl Earring", "Johannes Vermeer", 1665, "On loan"),
  row("The Night Watch", "Rembrandt", 1642, "In conservation"),
  row("The Garden of Earthly Delights", "Hieronymus Bosch", 1500, "On display"),
];

@ui("artworks")
@title("Artworks")
@pageSize(5)
export class Artworks extends Listing(Artwork, { searchable: true, filters: ArtworkFilters }) {
  // Mateu sorts and pages what is returned
  search(request: SearchRequest<ArtworkFilters>) {
    const text = request.searchText.toLowerCase();
    const artist = (request.filters?.artist ?? "").toLowerCase();
    return ROWS.filter((r) => `${r.title} ${r.artist}`.toLowerCase().includes(text))
      .filter((r) => r.artist.toLowerCase().includes(artist));
  }
}
