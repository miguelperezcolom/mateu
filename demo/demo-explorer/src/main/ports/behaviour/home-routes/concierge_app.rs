// Start on Guests even though Rooms comes first.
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

#[ui("/home-routes", app("Concierge"))]
#[derive(Default)]
pub struct ConciergeApp {}

impl AppPage for ConciergeApp {
    fn shell(&self) -> Option<AppShell> {
        Some(AppShell {
            menu: vec![
                MenuEntry::new("Rooms", "/rooms"),
                MenuEntry::new("Guests", "/guests"),
            ],
            wire: wire::AppDto::new().title("Concierge")
                .variant(wire::AppVariantDto::MenuOnTop).home_route("/guests"),
            ..AppShell::default()
        })
    }
}
