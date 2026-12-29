// Two columns keep the guest and room side by side.
use mateu::prelude::*;

#[ui("/guest-fields", title = "Registration", form_layout(columns = 2))]
pub struct GuestFields {
    guest: String,
    room: String,
}

impl Default for GuestFields {
    fn default() -> Self {
        Self {
            guest: "Ada Lovelace".into(),
            room: "102".into(),
        }
    }
}
