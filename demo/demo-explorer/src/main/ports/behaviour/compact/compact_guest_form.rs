// Keep the guest details together in a compact form.
use mateu::prelude::*;

#[ui("/compact-guest", title = "Guest — compact", compact)]
pub struct CompactGuestForm {
    name: String,
    email: String,
    #[field(date)] arrival: String,
    room: String,
}

impl Default for CompactGuestForm {
    fn default() -> Self {
        Self {
            name: "Ada Lovelace".into(),
            email: "ada@example.com".into(),
            arrival: "2026-12-20".into(),
            room: "214".into(),
        }
    }
}
