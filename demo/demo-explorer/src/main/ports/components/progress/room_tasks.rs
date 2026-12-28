// The scale counts completed tasks out of three.
use mateu::prelude::*;

#[ui("/room-tasks")]
#[derive(Default)]
pub struct RoomTasks {}

impl Page for RoomTasks {
    fn component(&self) -> Option<Component> {
        Some(wire::ProgressBarDto::new()
            .min(0).max(3).value(2.0)
            .text("2 of 3 tasks done")
            .into())
    }
}
