// The avatar appears in the page header.
use mateu::prelude::*;

#[ui("/guest-portrait", title = "Guest")]
pub struct GuestPortrait {
    #[field(page_avatar)]
    avatar: Component,
    room: String,
}

impl Default for GuestPortrait {
    fn default() -> Self {
        Self {
            avatar: Avatar::new("Ada Lovelace").into(),
            room: "102".into(),
        }
    }
}
