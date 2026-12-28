// The header shows status, last update and booking totals.
use mateu::prelude::*;

#[ui("/new-booking", overline = "Reservations", title_placeholder = "New booking…",
    subtitle = "Fill in the guest to give the booking its name")]
pub struct NewBookingPage {
    guest: String,
    room: String,
    #[field(header_badge(color = "success"))] status: String,
    #[field(header_badge("VIP", "warning"))] vip: bool,
    #[field(timestamp = "Last updated")] updated_at: String,
    #[field(kpi = "Nights")] nights: String,
    #[field(kpi = "Total")] total: String,
}

impl Default for NewBookingPage {
    fn default() -> Self {
        Self {
            guest: "".into(),
            room: "214".into(),
            status: "Confirmed".into(),
            vip: true,
            updated_at: "2026-11-08 09:30".into(),
            nights: "4".into(),
            total: "€ 1,240".into(),
        }
    }
}
