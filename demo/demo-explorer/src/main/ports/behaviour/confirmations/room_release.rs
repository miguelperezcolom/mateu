// Only release the room after explicit confirmation.
use mateu::prelude::*;

#[ui("/confirmations", title = "Room 214")]
pub struct RoomRelease {
    guest: String,
}

impl Default for RoomRelease {
    fn default() -> Self {
        Self {
            guest: "Ada Lovelace".into(),
        }
    }
}

#[actions]
impl RoomRelease {
    #[button("Release room")]
    #[action(confirmation_required = true, confirmation_title = "Release room 214?",
        confirmation_message = "Ada Lovelace's booking loses the room. This cannot be undone.",
        confirmation_text = "Release it", confirmation_denial_text = "Keep it")]
    fn release(&self) -> Message { Message::warning("Room 214 released") }
}
