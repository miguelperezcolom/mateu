// A disabled room stays visible alongside the available one.
use mateu::prelude::*;

#[ui("/available-rooms")]
#[derive(Default)]
pub struct AvailableRooms {}

impl Page for AvailableRooms {
    fn component(&self) -> Option<Component> {
        Some(wire::ResourceGridDto::new().columns(2).items(vec![
            wire::ResourceItemDto::new().id("102").title("Room 102").status_label("Free"),
            wire::ResourceItemDto::new().id("103").title("Room 103").status_label("Booked").disabled(true),
        ]).into())
    }
}
