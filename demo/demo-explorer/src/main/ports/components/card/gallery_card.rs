// The content slot holds the work on display.
use mateu::prelude::*;

#[ui("/gallery-card")]
#[derive(Default)]
pub struct GalleryCard {}

impl Page for GalleryCard {
    fn component(&self) -> Option<Component> {
        Some(Card::new(Text::new("Sunflowers — Room 12")).into())
    }
}
