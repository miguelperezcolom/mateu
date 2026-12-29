// Open the contact tab first.
use mateu::prelude::*;

#[ui("/guest-profile", title = "Guest profile")]
pub struct GuestProfileTabs {
    #[field(tab("Identity"))] name: String,
    #[field(tab("Identity"))] nationality: String,
    #[field(tab("Contact", open = true))] email: String,
    #[field(tab("Contact", open = true))] phone: String,
    #[field(tab("Preferences"))] pillow: String,
}

impl Default for GuestProfileTabs {
    fn default() -> Self {
        Self {
            name: "Ada Lovelace".into(),
            nationality: "British".into(),
            email: "ada@example.com".into(),
            phone: "+44 20 0000 0000".into(),
            pillow: "Feather".into(),
        }
    }
}
