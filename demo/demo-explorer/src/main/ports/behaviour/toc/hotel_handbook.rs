// The table of contents links to each section.
use mateu::prelude::*;

#[ui("/handbook", title = "Hotel handbook", toc)]
pub struct HotelHandbook {
    #[field(section("Arrival"))] check_in_from: String,
    #[field(section("Rooms"), multiline)] rooms: String,
    #[field(section("Restaurant"), multiline)] restaurant: String,
    #[field(section("Spa"), multiline)] spa: String,
    #[field(section("Excursions"), multiline)] excursions: String,
    #[field(section("Departure"), multiline)] departure: String,
}

impl Default for HotelHandbook {
    fn default() -> Self {
        Self {
            check_in_from: "15:00".into(),
            rooms: "…".into(),
            restaurant: "…".into(),
            spa: "…".into(),
            excursions: "…".into(),
            departure: "…".into(),
        }
    }
}
