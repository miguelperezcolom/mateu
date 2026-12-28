// Search four artists and open a biography beside the list.
import { CollectionDetail, Text, ui } from "@mateu-io/server";

type Artist = [string, string, string, string, number, string];
const artists: Artist[] = [
  ["monet", "Claude Monet", "French", "1840–1926", 14,
      "Founder of Impressionism; painted the water lilies of Giverny for thirty years."],
  ["hokusai", "Katsushika Hokusai", "Japanese", "1760–1849", 9,
      "Ukiyo-e master, best known for the Thirty-six Views of Mount Fuji."],
  ["kahlo", "Frida Kahlo", "Mexican", "1907–1954", 3,
      "Self-portraits that mix Mexican folk art with surrealism."],
  ["durer", "Albrecht Dürer", "German", "1471–1528", 22,
      "Painter and printmaker of the Northern Renaissance."],
];

@ui("collection-detail")
export class ArtistDirectory extends CollectionDetail<Artist> {
  rows(search: string | null) {
    return artists.filter(a => (a[1] + " " + a[2]).toLowerCase().includes((search ?? "").toLowerCase()));
  }
  idOf(a: Artist) { return a[0]; }
  titleOf(a: Artist) { return a[1]; }
  override captionOf(a: Artist) { return a[2] + " · " + a[3]; }
  override badgesOf(a: Artist) { return [{ label: a[4] + " works" }]; }
  override listLabel(count: number) { return count + " artists"; }
  detail(a: Artist) { return new Text({ text: a[1] + " · " + a[2] + " · " + a[3] + " · " + a[5] }); }
}
