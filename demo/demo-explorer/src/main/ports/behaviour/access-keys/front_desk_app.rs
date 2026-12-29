// Expose menu and form actions through access keys.
use mateu::prelude::*;

#[ui("/check-in", title = "Check-in")]
pub struct CheckInPage { guest: String }

impl Default for CheckInPage {
    fn default() -> Self { Self { guest: "Ada Lovelace".into() } }
}

#[actions]
impl CheckInPage {
    #[button]
    fn assign_room(&self) -> Message { Message::new("Room assigned") }
    #[button]
    fn print_card(&self) -> Message { Message::new("Registration card printed") }
}

#[ui("/access-keys", app("Front desk", variant = "MENU_ON_TOP", access_keys = true))]
#[derive(Default)]
pub struct FrontDeskApp {}

#[actions]
impl FrontDeskApp {
    #[menu_item("Check-in", view = CheckInPage)]
    fn check_in(&self) {}
}
