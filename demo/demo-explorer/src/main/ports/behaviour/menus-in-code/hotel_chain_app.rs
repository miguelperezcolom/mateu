// Compute the Hotels menu and bind each hotel code to the same record page.
use mateu::prelude::*;
#[ui("/menus-in-code", app("Hotel chain", variant = "MENU_ON_LEFT"))]
#[derive(Default)]
pub struct HotelChainApp;

impl AppPage for HotelChainApp {
    fn menu(&self) -> Option<Vec<MenuEntry>> {
        let hotels = ["Palma", "Ibiza", "Lisbon"];
        let links = hotels.map(|h| MenuEntry::new(h, format!("/hotels/{}", h.to_lowercase())));
        Some(vec![MenuEntry::new(format!("Hotels ({})", hotels.len()), "/hotels").submenus(links)])
    }
}

#[ui("/menus-in-code/hotels/:code", read_only)]
pub struct HotelPage { code: String, rooms: String }

impl Default for HotelPage {
    fn default() -> Self { Self { code: String::new(), rooms: "120".into() } }
}
