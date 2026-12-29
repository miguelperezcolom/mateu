// The page header shows the route back to the home page.
use mateu::prelude::*;

#[ui("/artwork-trail-page", title = "Sunflowers", breadcrumbs(("Home", "/home")))]
pub struct ArtworkTrailPage {
    room: String,
}

impl Default for ArtworkTrailPage {
    fn default() -> Self {
        Self {
            room: "Room 12".into(),
        }
    }
}
