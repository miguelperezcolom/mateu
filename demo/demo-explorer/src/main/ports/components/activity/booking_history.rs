// Each event has a stable id and a timestamp.
use mateu::prelude::*;

#[ui("/booking-history")]
#[derive(Default)]
pub struct BookingHistory {}

impl Page for BookingHistory {
    fn component(&self) -> Option<Component> {
        Some(wire::TimelineDto::new().items(vec![
            wire::TimelineItemDto::new().id("1").title("Booked").timestamp("08:40"),
            wire::TimelineItemDto::new().id("2").title("Deposit paid").timestamp("09:10"),
        ]).into())
    }
}
