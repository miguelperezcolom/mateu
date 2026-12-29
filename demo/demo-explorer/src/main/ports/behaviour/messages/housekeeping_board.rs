// Mark room 214 clean and offer to restore its previous status.
use mateu::prelude::*;
use std::sync::Mutex;

static ROOM_214: Mutex<&str> = Mutex::new("Dirty");

#[ui("/housekeeping", title = "Housekeeping")]
#[derive(Default)]
pub struct HousekeepingBoard;

#[actions]
impl HousekeepingBoard {
    #[button("Success")]
    fn success(&self) -> Message { Message::new("Room 118 inspected") }

    #[button("Error")]
    fn error(&self) -> Message { Message::error("The minibar sensor of 214 is offline") }

    #[button("Mark clean")]
    fn mark_clean(&self) -> Message {
        *ROOM_214.lock().unwrap() = "Clean";
        Message::new("Room 214 marked clean").undo("Undo", "restore", Some(serde_json::json!({"status":"Dirty"})))
    }
    #[action]
    fn restore(&self, p: Parameters) -> Message {
        let mut status = ROOM_214.lock().unwrap();
        if p.0.get("status").and_then(|v| v.as_str()) == Some("Dirty") { *status = "Dirty"; }
        Message::new(format!("Room 214 is {status} again"))
    }
}
