// Two flexible tracks share the available space.
use mateu::prelude::*;

#[ui("/gallery-columns")]
#[derive(Default)]
pub struct GalleryColumns {}

impl Page for GalleryColumns {
    fn component(&self) -> Option<Component> {
        Some(ResponsiveGrid::new(parts![Text::new("Paintings"), Text::new("Sculpture")])
            .columns(["1fr", "1fr"].map(String::from)).gap("1rem").into())
    }
}
