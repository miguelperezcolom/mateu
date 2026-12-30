// The stay spans both columns above the guest and room.
use mateu::prelude::*;

#[ui("/reservation", title = "Reservation", zones(("left", "64%"), ("right", "36%")))]
pub struct ReservationDesk {
    #[field(section("Stay"))] locator: String,
    #[field(section("Guest", zone = "left"))] guest: String,
    #[field(section("Guest", zone = "left"))] email: String,
    #[field(section("Room", zone = "right"))] room: String,
    #[field(section("Payment", zone = "right"))] card: String,
}

impl Default for ReservationDesk {
    fn default() -> Self {
        Self {
            locator: "ABC123".into(),
            guest: "Ada Lovelace".into(),
            email: "ada@example.com".into(),
            room: "214".into(),
            card: "**** 4242".into(),
        }
    }
}
