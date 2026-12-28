// Search four artists and open a biography beside the list.
use mateu::prelude::*;

type Artist = (&'static str, &'static str, &'static str, &'static str, i64, &'static str);
const ARTISTS: [Artist; 4] = [
    ("monet", "Claude Monet", "French", "1840–1926", 14,
      "Founder of Impressionism; painted the water lilies of Giverny for thirty years."),
    ("hokusai", "Katsushika Hokusai", "Japanese", "1760–1849", 9,
      "Ukiyo-e master, best known for the Thirty-six Views of Mount Fuji."),
    ("kahlo", "Frida Kahlo", "Mexican", "1907–1954", 3,
      "Self-portraits that mix Mexican folk art with surrealism."),
    ("durer", "Albrecht Dürer", "German", "1471–1528", 22,
      "Painter and printmaker of the Northern Renaissance."),
];

#[ui("/collection-detail")]
#[derive(Default)]
pub struct ArtistDirectory;

impl CollectionDetail for ArtistDirectory {
    type Row = Artist;
    async fn rows(&self, search: &str, _: &RequestContext) -> Result<Vec<Artist>, ActionError> {
        let needle = search.to_lowercase();
        Ok(ARTISTS.into_iter().filter(|a| {
            format!("{} {}", a.1, a.2).to_lowercase().contains(&needle)
        }).collect())
    }
    fn id_of(&self, a: &Artist) -> String { a.0.into() }
    fn title_of(&self, a: &Artist) -> String { a.1.into() }
    fn caption_of(&self, a: &Artist) -> Option<String> { Some(format!("{} · {}", a.2, a.3)) }
    fn badges_of(&self, a: &Artist) -> Vec<CollectionBadge> {
        vec![CollectionBadge::new(format!("{} works", a.4))]
    }
    fn list_label(&self, n: usize) -> String { format!("{n} artists") }
    fn detail(&self, a: &Artist) -> Component {
        Text::new(format!("{} · {} · {} · {}", a.1, a.2, a.3, a.5)).into()
    }
}
