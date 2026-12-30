// Display the trip steps in a rail.
use mateu::prelude::*;

#[ui("/progress-styles", title = "Trip — guided-process rail", wizard(progress = "rail"))]
pub struct RailTrip {
    #[field(step = 1, required)] destination: String,
    #[field(step = 2)] nights: i64,
    #[field(step = 3)] travellers: i64,
    #[field(step = 4, plain_text)] message: String,
}

impl Default for RailTrip {
    fn default() -> Self {
        Self {
            destination: "Lisbon".into(),
            nights: 3,
            travellers: 2,
            message: "".into(),
        }
    }
}

impl Wizard for RailTrip {
    fn step_title(&self, n: i64) -> Option<String> {
        Some(["Where", "When", "Who", "Booked"][(n - 1) as usize].into())
    }
}

#[actions]
impl RailTrip {
    #[wizard_completion("Book")]
    fn book(&mut self) {
        self.message = "Trip booked.".into();
    }
}
