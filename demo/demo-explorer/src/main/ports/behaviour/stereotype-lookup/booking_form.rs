// Search by guest name and keep only the guest id in the booking.
use mateu::prelude::*;
const GUESTS: [(&str, &str); 5] = [
    ("g1", "Ada Lovelace"), ("g2", "Alan Turing"), ("g3", "Grace Hopper"),
    ("g4", "Margaret Hamilton"), ("g5", "Linus Torvalds"),
];

#[ui("/stereotype-lookup", title = "Booking")]
pub struct BookingForm { #[field(lookup)] guest_id: String }

impl Default for BookingForm {
    fn default() -> Self { Self { guest_id: "g2".into() } }
}

impl Page for BookingForm {
    fn options(&self, _: &str) -> Vec<wire::OptionDto> {
        GUESTS.iter().map(|&(id, name)| wire::OptionDto::new().value(id).label(name)).collect()
    }
    fn lookup_label(&self, _: &str, value: &serde_json::Value) -> Option<String> {
        GUESTS.iter().find(|(id, _)| value == id).map(|(_, name)| name.to_string())
    }
}

#[actions]
impl BookingForm {
    #[button]
    fn book(&self) -> Message { Message::new(format!("Booking for guest id {}", self.guest_id)) }
}
