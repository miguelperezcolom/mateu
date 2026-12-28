// Fields with the same tab name share a panel.
use mateu::prelude::*;

#[ui("/booking-tabs", title = "Booking")]
pub struct BookingTabs {
    #[field(tab("Stay"))]
    guest: String,
    #[field(tab("Stay"))]
    room: String,
    #[field(tab("Contact"))]
    email: String,
}

impl Default for BookingTabs {
    fn default() -> Self {
        Self {
            guest: "Ada Lovelace".into(),
            room: "102".into(),
            email: "ada@example.com".into(),
        }
    }
}
