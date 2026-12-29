// Show the two notices every time the page opens.
use mateu::prelude::*;

#[ui("/front-desk", title = "Front desk")]
pub struct MaintenanceNotices {
    room: String,
}

impl Default for MaintenanceNotices {
    fn default() -> Self {
        Self {
            room: "214".into(),
        }
    }
}

#[actions]
impl MaintenanceNotices {
    #[banner("INFO", "Lift maintenance")]
    fn lift(&self) -> String { "The east lift is out of service until 14:00.".into() }

    #[banner("WARNING", "Overbooking risk")]
    fn overbooking(&self) -> String { "Saturday is at 103% — confirm the walk-in policy.".into() }
}
