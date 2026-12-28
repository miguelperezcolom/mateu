//! The Rust twin (mateu crate): the row's fields are the columns; `List` is a list you search.
use mateu::prelude::*;

#[model]
#[derive(Default, Clone)]
pub struct Artwork {
    title: String,
    artist: String,
    year: i32,
    #[field(status(mappings = [("On display", "SUCCESS"), ("On loan", "INFO"), ("In conservation", "WARNING")]))]
    status: String,
}

#[model]
#[derive(Default)]
pub struct ArtworkFilters {
    artist: Option<String>,
}

#[rustfmt::skip]
const ROWS: [(&str, &str, i32, &str); 8] = [
    ("The Starry Night", "Vincent van Gogh", 1889, "On display"),
    ("Sunflowers", "Vincent van Gogh", 1888, "On loan"),
    ("Las Meninas", "Diego Velázquez", 1656, "On display"),
    ("The Kiss", "Gustav Klimt", 1908, "In conservation"),
    ("Water Lilies", "Claude Monet", 1916, "On display"),
    ("Girl with a Pearl Earring", "Johannes Vermeer", 1665, "On loan"),
    ("The Night Watch", "Rembrandt", 1642, "In conservation"),
    ("The Garden of Earthly Delights", "Hieronymus Bosch", 1500, "On display"),
];

#[ui("/artworks", title = "Artworks", page_size = 5)]
#[derive(Default)]
pub struct Artworks;

impl List for Artworks {
    type Row = Artwork;
    type Filters = ArtworkFilters;
    // Mateu sorts and pages what is returned
    async fn search(&self, query: Query<ArtworkFilters>) -> Result<Found<Artwork>, ActionError> {
        let text = query.text.to_lowercase();
        let artist = query.filters.artist.unwrap_or_default().to_lowercase();
        let rows = ROWS.iter().map(|&(title, by, year, status)| Artwork { title: title.into(), artist: by.into(), year, status: status.into() });
        let found = rows.filter(|r| format!("{} {}", r.title, r.artist).to_lowercase().contains(&text));
        Ok(found.filter(|r| r.artist.to_lowercase().contains(&artist)).collect::<Vec<_>>().into())
    }
    fn searchable(&self) -> bool {
        true
    }
}
