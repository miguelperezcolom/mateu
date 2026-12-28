// The field holds the message and its marker sets the tone.
use mateu::prelude::*;

#[ui("/desk-notices", title = "Front desk")]
pub struct DeskNotices {
    #[field(notice("info"))]
    arrivals: String,
    #[field(notice("warning"))]
    rooms: String,
}

impl Default for DeskNotices {
    fn default() -> Self {
        Self {
            arrivals: "42 arrivals today".into(),
            rooms: "3 rooms need cleaning".into(),
        }
    }
}
