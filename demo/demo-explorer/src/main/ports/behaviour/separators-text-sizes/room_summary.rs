// Use a heading, a small caption and a separator before the minibar.
use mateu::prelude::*;

#[ui("/room-summary", title = "Room 214")]
pub struct RoomSummary {
    #[field(text_field(container = "h3", size = "xl"))] headline: String,
    #[field(text_field(size = "xs", no_margins = true))] caption: String,
    guest: String,
    nights: String,
    #[field(separator_before)] minibar: String,
    housekeeping: String,
}

impl Default for RoomSummary {
    fn default() -> Self {
        Self {
            headline: "Sea-view double".into(),
            caption: "Last cleaned today at 11:20".into(),
            guest: "Ada Lovelace".into(),
            nights: "4".into(),
            minibar: "Restocked".into(),
            housekeeping: "Turndown at 19:00".into(),
        }
    }
}
