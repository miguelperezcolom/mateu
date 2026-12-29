// Read live field values in a section caption, field label and action.
use mateu::prelude::*;

#[ui("/room-rate", title = "Room rate")]
pub struct RoomRate {
    #[field(section("Rate for ${state.guest || 'a guest'}"))] guest: String,
    currency: String,
    #[field(section("Stay"), label("Price per night (${state.currency})"))] price: f64,
    nights: i64,
}

impl Default for RoomRate {
    fn default() -> Self {
        Self {
            guest: "Ada".into(),
            currency: "EUR".into(),
            price: 120.0,
            nights: 3,
        }
    }
}

#[actions]
impl RoomRate {
    #[button("Charge ${state.nights} nights")]
    fn charge(&self) -> Message {
        Message::success(format!("{} pays {} {}", self.guest, self.price * self.nights as f64, self.currency))
    }
}
