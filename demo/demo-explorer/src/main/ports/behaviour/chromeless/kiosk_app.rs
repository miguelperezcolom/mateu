// Open Rooms and Guests from a kiosk without navigation chrome.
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

#[ui("/kiosk", app("Kiosk", chromeless = true))]
#[derive(Default)]
pub struct KioskApp;

#[actions]
impl KioskApp {
    #[menu_item("Rooms", view = RoomsPage)]
    fn rooms(&self) {}
    #[menu_item("Guests", view = GuestsPage)]
    fn guests(&self) {}
}
