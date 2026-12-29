// Serve the model on its own route alongside the YAML template.
use mateu::prelude::*;

#[ui("/models/general-overview-page", title = "SMK — Statens Museum for Kunst", read_only)]
pub struct SmkMuseum {
    name: String,
    city: String,
    country: String,
    founded: i64,
    works: i64,
    departments: i64,
    director: String,
    website: String,
    description: String,
}

impl Default for SmkMuseum {
    fn default() -> Self {
        Self {
            name: "SMK — Statens Museum for Kunst".into(),
            city: "Copenhagen".into(),
            country: "Denmark".into(),
            founded: 1896,
            works: 640,
            departments: 4,
            director: "Mikkel Bogh".into(),
            website: "https://open.smk.dk".into(),
            description: "The National Gallery of Denmark: the Danish Golden Age, Dutch masters, prints and drawings and the royal cast collection.".into(),
        }
    }
}
