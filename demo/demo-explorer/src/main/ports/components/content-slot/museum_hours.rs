// The fallback appears when the content service has no announcement.
use mateu::prelude::*;

#[ui("/museum-hours", title = "Opening hours")]
#[derive(Default)]
pub struct MuseumHours {
    #[field(content_slot("museum.visit.hours", "Open until 18:00"))]
    hours: String,
}
