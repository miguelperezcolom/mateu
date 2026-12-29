// Serve the model on its own route alongside the YAML template.
use mateu::prelude::*;

#[ui("/models/item-overview-page", title = "Water Lilies", read_only)]
pub struct WaterLilies {
    id: String,
    title: String,
    artist: String,
    date: String,
    classification: String,
    medium: String,
    dimensions: String,
    museum: String,
    gallery: String,
    credit_line: String,
    description: String,
    image: String,
}

impl Default for WaterLilies {
    fn default() -> Self {
        Self {
            id: "a1".into(),
            title: "Water Lilies".into(),
            artist: "Claude Monet".into(),
            date: "1906".into(),
            classification: "Painting".into(),
            medium: "Oil on canvas".into(),
            dimensions: "89.9 × 94.1 cm".into(),
            museum: "The Met".into(),
            gallery: "On loan to SMK".into(),
            credit_line: "Bequest of Mrs. H. O. Havemeyer, 1929".into(),
            description: "One of some 250 paintings of the lily pond at Giverny. The horizon has gone: only water, reflected sky and the flowers remain.".into(),
            image: "https://images.metmuseum.org/CRDImages/ep/mobile-large/DT47.jpg".into(),
        }
    }
}
