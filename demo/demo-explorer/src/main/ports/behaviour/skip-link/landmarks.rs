// Tab to the button after following the skip link.
use mateu::prelude::*;

#[ui("/skip-link", title = "Skip the menu")]
pub struct Landmarks {
}

impl Default for Landmarks {
    fn default() -> Self {
        Self {
        }
    }
}

#[actions]
impl Landmarks {
    #[button]
    fn i_am_in_the_content(&self) -> Message { Message::new("You reached the content") }
}
