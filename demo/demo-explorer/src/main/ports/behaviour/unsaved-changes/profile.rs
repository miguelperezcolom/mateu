// Saving clears the navigation warning.
use mateu::prelude::*;

#[ui("/profile", title = "Profile", confirm_on_navigation_if_dirty)]
pub struct ProfileEditor {
    name: String,
    email: String,
}

impl Default for ProfileEditor {
    fn default() -> Self {
        Self { name: "Ada Lovelace".into(), email: "ada@example.com".into() }
    }
}

#[actions]
impl ProfileEditor {
    #[button]
    fn save(&self) -> UiCommand { UiCommand::mark_as_clean() }

    #[button]
    fn mark_dirty(&self) -> UiCommand { UiCommand::mark_as_dirty() }
}
