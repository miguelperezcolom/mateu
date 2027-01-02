// The work appears beside its gallery.
use mateu::prelude::*;

#[ui("/gallery-split")]
#[derive(Default)]
pub struct GallerySplit {}

impl Page for GallerySplit {
    fn component(&self) -> Option<Component> {
        Some(SplitLayout::new(Text::new("Gallery 1"), Text::new("Sunflowers")).into())
    }
}
