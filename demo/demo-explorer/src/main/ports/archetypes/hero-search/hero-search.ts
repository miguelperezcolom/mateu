// Search the collection by artist, title, classification or year.
import { HeroSearchListing, type SearchRequest, ui } from "@mateu-io/server";

class Artwork {
  title = "";
  artist = "";
  classification = "";
  year = 0;
}

const rows = [
  Object.assign(new Artwork(), { title: "The Harvesters", artist: "Pieter Bruegel", classification: "Painting", year: 1565 }),
  Object.assign(new Artwork(), { title: "Water Lilies", artist: "Claude Monet", classification: "Painting", year: 1906 }),
  Object.assign(new Artwork(), { title: "The Great Wave", artist: "Katsushika Hokusai", classification: "Print", year: 1831 }),
  Object.assign(new Artwork(), { title: "Bust of a Woman", artist: "Pablo Picasso", classification: "Sculpture", year: 1931 }),
  Object.assign(new Artwork(), { title: "Self-Portrait", artist: "Vincent van Gogh", classification: "Painting", year: 1887 }),
  Object.assign(new Artwork(), { title: "Melencolia I", artist: "Albrecht Dürer", classification: "Print", year: 1514 }),
];

@ui("hero-search")
export class ArtworkHeroSearch extends HeroSearchListing(Artwork) {
  override heroTitle() { return "Find an artwork"; }
  override heroSubtitle() {
    return "Try “monet”, “print” or a year — then narrow it with the classification facet";
  }
  search(request: SearchRequest) {
    const text = (request.searchText ?? "").toLowerCase();
    return rows.filter(a => [a.title, a.artist, a.classification, a.year].join(" ").toLowerCase().includes(text));
  }
}
