// Serve the model on its own route alongside the YAML template.
use mateu::prelude::*;

#[ui("/models/advanced-create-edit-page", title = "New artwork")]
#[derive(Default)]
pub struct NewArtwork {
    #[field(required)] title: String,
    #[field(required)] artist: String,
    year: i64,
    classification: String,
    medium: String,
    dimensions: String,
    credit_line: String,
}

#[actions]
impl NewArtwork {
    #[button("Save")]
    fn save(&self) -> Message {
        Message::success(format!("Saved “{}” by {}", self.title, self.artist))
    }
}
