// Supply the state and actions for collection-detail-page in routes.yaml.

export class ArtistRecord {
  id: string | null = null;
  name: string | null = null;
  nationality: string | null = null;
  lived: string | null = null;
  works = 0;
  bio: string | null = null;

  onHydrated() {
    const artists: Record<string, [string, string, string, number, string]> = {
      monet: ["Claude Monet", "French", "1840–1926", 14,
        "Founder of Impressionism; painted the water lilies of Giverny for thirty years."],
      hokusai: ["Katsushika Hokusai", "Japanese", "1760–1849", 9,
        "Ukiyo-e master, best known for the Thirty-six Views of Mount Fuji."],
      kahlo: ["Frida Kahlo", "Mexican", "1907–1954", 3,
        "Self-portraits that mix Mexican folk art with surrealism."],
      durer: ["Albrecht Dürer", "German", "1471–1528", 22,
        "Painter and printmaker of the Northern Renaissance."],
    };
    const row = this.id && Object.hasOwn(artists, this.id) ? artists[this.id] : undefined;
    if (row) [this.name, this.nationality, this.lived, this.works, this.bio] = row;
  }
}
