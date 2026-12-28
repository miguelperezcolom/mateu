// A text field displays the caption without an input.
use mateu::prelude::*;

#[ui("/gallery-caption", title = "Gallery 1")]
pub struct GalleryCaption {
    #[field(text_field("p"))]
    caption: String,
}

impl Default for GalleryCaption {
    fn default() -> Self {
        Self {
            caption: "Sunflowers".into(),
        }
    }
}
