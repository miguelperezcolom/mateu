// Group the reports in a left-hand menu.
use mateu::prelude::*;

#[ui("/rooms", title = "Rooms")]
pub struct RoomsPage { room: String, status: String }

impl Default for RoomsPage {
    fn default() -> Self {
        Self { room: "214".into(), status: "Ready".into() }
    }
}

#[ui("/guests", title = "Guests")]
pub struct GuestsPage { guest: String }

impl Default for GuestsPage {
    fn default() -> Self {
        Self { guest: "Ada Lovelace".into() }
    }
}

#[ui("/shell-variants", app("Menu on the left", variant = "MENU_ON_LEFT"))]
#[derive(Default)]
pub struct ShellApp {}

#[actions]
impl ShellApp {
    #[menu_item("Rooms", view = RoomsPage)]
    fn rooms(&self) {}
    #[menu_item("Guests", view = GuestsPage)]
    fn guests(&self) {}
    #[menu_item("Occupancy", group = "Reports", view = RoomsPage)]
    fn occupancy(&self) {}
    #[menu_item("Arrivals", group = "Reports", view = GuestsPage)]
    fn arrivals(&self) {}
}
