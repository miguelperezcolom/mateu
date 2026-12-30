// Find and edit artworks in the in-memory collection.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Default, Clone)]
pub struct Artwork {
    id: String,
    #[field(required)] title: String,
    artist: String,
    classification: String,
    year: i32,
}

static ROWS: LazyLock<Mutex<Vec<Artwork>>> = LazyLock::new(|| Mutex::new(vec![
    Artwork { id: "a1".into(), title: "Water Lilies".into(), artist: "Claude Monet".into(), classification: "PAINTING".into(), year: 1906 },
    Artwork { id: "a2".into(), title: "The Great Wave".into(), artist: "Katsushika Hokusai".into(), classification: "PRINT".into(), year: 1831 },
    Artwork { id: "a3".into(), title: "The Thinker".into(), artist: "Auguste Rodin".into(), classification: "SCULPTURE".into(), year: 1904 },
    Artwork { id: "a4".into(), title: "Melencolia I".into(), artist: "Albrecht Dürer".into(), classification: "PRINT".into(), year: 1514 },
]));

#[ui("/auto-crud", title = "Artworks")]
#[derive(Default)]
pub struct ArtworkCrud;

impl Crud for ArtworkCrud {
    type Row = Artwork;
    fn can_delete(&self) -> bool { false }
    async fn fetch(&self, text: &str) -> Result<Vec<Artwork>, ActionError> {
        Ok(ROWS.lock().unwrap().iter().filter(|a| a.title.to_lowercase().contains(&text.to_lowercase()))
            .cloned().collect())
    }
    async fn get(&self, id: &str) -> Result<Option<Artwork>, ActionError> {
        Ok(ROWS.lock().unwrap().iter().find(|a| a.id == id).cloned())
    }
    async fn save(&self, mut artwork: Artwork) -> Result<(), ActionError> {
        let mut rows = ROWS.lock().unwrap();
        if artwork.id.is_empty() {
            artwork.id = (1..).map(|i| format!("a{i}")).find(|id| rows.iter().all(|a| a.id != *id)).unwrap();
        }
        rows.retain(|a| a.id != artwork.id);
        rows.push(artwork);
        Ok(())
    }
    async fn delete(&self, id: &str) -> Result<(), ActionError> {
        ROWS.lock().unwrap().retain(|a| a.id != id);
        Ok(())
    }
}
