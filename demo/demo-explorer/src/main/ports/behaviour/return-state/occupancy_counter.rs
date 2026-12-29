// Count arrivals and departures and show the last check time.
use mateu::prelude::*;
#[ui("/return-state", title = "Occupancy")]
pub struct OccupancyCounter {
    #[field(section = "Guests in house")] guests: i64,
    #[field(plain_text)] updated_at: String,
    #[field(section = "Shift")] receptionist: String,
}

impl Default for OccupancyCounter {
    fn default() -> Self { Self { guests: 140, updated_at: String::new(), receptionist: "Grace".into() } }
}

#[actions]
impl OccupancyCounter {
    #[button("Arrival (+1)")] fn arrival(&mut self) -> Effect { self.guests += 1; Effect::Refresh }
    #[button("Departure (−1)")] fn departure(&mut self) -> Effect { self.guests -= 1; Effect::Refresh }
    #[button("Check time")]
    fn check(&mut self) -> Effect { self.updated_at = chrono::Local::now().format("%H:%M:%S").to_string(); Effect::Refresh }
}
