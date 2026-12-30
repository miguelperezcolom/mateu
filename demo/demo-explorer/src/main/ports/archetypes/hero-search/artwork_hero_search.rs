// Search the collection by artist, title, classification or year.
use mateu::prelude::*;
#[model]
#[derive(Default, Clone)]
pub struct Artwork {
    title: String,
    artist: String,
    classification: String,
    year: i32,
}

fn artworks() -> Vec<Artwork> { vec![
    Artwork { title: "The Harvesters".into(), artist: "Pieter Bruegel".into(), classification: "Painting".into(), year: 1565 },
    Artwork { title: "Water Lilies".into(), artist: "Claude Monet".into(), classification: "Painting".into(), year: 1906 },
    Artwork { title: "The Great Wave".into(), artist: "Katsushika Hokusai".into(), classification: "Print".into(), year: 1831 },
    Artwork { title: "Bust of a Woman".into(), artist: "Pablo Picasso".into(), classification: "Sculpture".into(), year: 1931 },
    Artwork { title: "Self-Portrait".into(), artist: "Vincent van Gogh".into(), classification: "Painting".into(), year: 1887 },
    Artwork { title: "Melencolia I".into(), artist: "Albrecht Dürer".into(), classification: "Print".into(), year: 1514 },
] }

#[ui("/hero-search")]
#[derive(Default)]
pub struct ArtworkHeroSearch;

impl List for ArtworkHeroSearch {
    type Row = Artwork;
    type Filters = NoFilters;
    fn searchable(&self) -> bool { true }
    fn hero(&self) -> Option<Hero> {
        Some(Hero {
            title: "Find an artwork".into(),
            subtitle: Some("Try “monet”, “print” or a year — then narrow it with the classification facet".into()),
            image: None,
        })
    }
    async fn search(&self, query: Query<NoFilters>) -> Result<Found<Artwork>, ActionError> {
        let text = query.text.to_lowercase();
        Ok(artworks().into_iter().filter(|a| {
            format!("{} {} {} {}", a.title, a.artist, a.classification, a.year).to_lowercase().contains(&text)
        }).collect::<Vec<_>>().into())
    }
}
