// Spacing separates the two labels in a row.
use mateu::prelude::*;

#[ui("/room-labels")]
#[derive(Default)]
pub struct RoomLabels {}

impl Page for RoomLabels {
    fn component(&self) -> Option<Component> {
        Some(HorizontalLayout::new(parts![Text::new("Room 12"), Text::new("Sunflowers")]).spacing(true).into())
    }
}
