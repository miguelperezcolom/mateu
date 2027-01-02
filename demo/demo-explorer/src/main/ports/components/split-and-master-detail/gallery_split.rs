// The work appears beside its gallery.
use mateu::prelude::*;

#[ui("/gallery-split")]
#[derive(Default)]
pub struct GallerySplit {}

impl Page for GallerySplit {
    fn component(&self) -> Option<Component> {
        // the name folds the panel behind a button on a phone
        let split = SplitLayout::new(Text::new("Gallery 1"), Text::new("Sunflowers"))
            .master_label("Galleries")
            .master_width("16rem");
        Some(split.into())
    }
}
