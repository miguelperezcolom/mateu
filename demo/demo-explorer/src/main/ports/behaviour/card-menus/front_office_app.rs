// Group destinations into cards under Quick access.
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

#[ui("/card-menus", app("Front office"))]
#[derive(Default)]
pub struct FrontOfficeApp {}

impl AppPage for FrontOfficeApp {
    fn shell(&self) -> Option<AppShell> {
        Some(AppShell {
            menu: vec![
                MenuEntry::new("Rooms", "/rooms"),
                MenuEntry::new("Quick access", "/quick").cards().submenus([
                    MenuEntry::new("Room plan", "/rooms").description("Who is in which room"),
                    MenuEntry::new("Guest list", "/guests").description("Today's arrivals and departures"),
                    MenuEntry::new("Billing", "/billing").description("Two destinations, shown as the card's actions")
                        .submenus([MenuEntry::new("Folios", "/rooms"), MenuEntry::new("Invoices", "/guests")]),
                ]),
            ],
            wire: wire::AppDto::new().title("Front office")
                .variant(wire::AppVariantDto::MenuOnTop).home_route("/rooms"),
            ..AppShell::default()
        })
    }
}
