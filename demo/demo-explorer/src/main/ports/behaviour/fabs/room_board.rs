// The floating actions apply to the next room.
use mateu::prelude::*;

#[ui("/rooms", title = "Rooms to clean")]
pub struct RoomBoard {
    next: String,
}

impl Default for RoomBoard {
    fn default() -> Self {
        Self {
            next: "214".into(),
        }
    }
}

#[actions]
impl RoomBoard {
    #[fab("vaadin:plus", "Report an incident", order = 0)]
    fn report_incident(&self) -> Message {
        Message::warning(format!("Incident reported for room {}", self.next))
    }

    #[fab("vaadin:check", "Mark clean", order = 1)]
    fn mark_clean(&self) -> Message {
        Message::new(format!("Room {} marked clean", self.next))
    }
}
