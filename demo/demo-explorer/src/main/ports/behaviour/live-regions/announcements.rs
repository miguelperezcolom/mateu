// Use an assertive announcement only when speech must be interrupted.
use mateu::prelude::*;

#[ui("/live-regions", title = "Announcements")]
pub struct Announcements {
}

impl Default for Announcements {
    fn default() -> Self {
        Self {
        }
    }
}

#[actions]
impl Announcements {
    #[button]
    fn announce_saved(&self) -> UiCommand { UiCommand::announce("Three records were archived") }

    #[button]
    fn announce_urgent(&self) -> UiCommand {
        UiCommand::announce_assertive("The connection to the payment service was lost")
    }

    #[button]
    fn show_an_error(&self) -> Message { Message::error("The export failed: the disk is full") }
}
