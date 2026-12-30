//! The Rust twin (mateu crate): fields are the form; options put some of them in its header.
use mateu::prelude::*;

#[ui("/booking", title = "Booking HB-20431", overline = "Reservations", subtitle = "Lucía Fernández · 3 nights · Deluxe sea view", form_layout(columns = 2))]
pub struct BookingPage {
    #[field(timestamp = "Last updated")]
    updated: String,
    #[field(header_badge(color = "success"))]
    status: String,
    #[field(header_badge(color = "contrast"))]
    payment: String,
    #[field(kpi = "Arrival")]
    arrival: String,
    #[field(kpi = "Total")]
    total: String,
    guest: String,
    adults: u8,
}

impl Default for BookingPage {
    fn default() -> Self {
        Self {
            updated: "8 Nov 2026, 10:42".into(),
            status: "Confirmed".into(),
            payment: "Prepaid".into(),
            arrival: "14 Nov 2026".into(),
            total: "€ 1,284.00".into(),
            guest: "Lucía Fernández".into(),
            adults: 2,
        }
    }
}

#[actions]
impl BookingPage {
    #[toolbar(button_style = "primary")]
    fn send_confirmation(&self) -> Message {
        Message::success("Confirmation sent to lucia.fernandez@example.com")
    }
}
