// Only the second copy of the preferences wraps.
use mateu::prelude::*;

#[ui("/guest-card", title = "Guest card", plain_text)]
pub struct GuestCard {
    name: String,
    #[field(date)] arrival: String,
    nights: i64,
    preferences_cut: String,
    #[field(multiline)] preferences_wrapped: String,
}

impl Default for GuestCard {
    fn default() -> Self {
        Self { 
            name: "Ada Lovelace".into(), arrival: "2026-12-20".into(), nights: 4,
            preferences_cut: "Quiet room away from the lift, extra pillows, sparkling water on arrival, late breakfast".into(),
            preferences_wrapped: "Quiet room away from the lift, extra pillows, sparkling water on arrival, late breakfast".into(),
        }
    }
}
