// A virtual list takes a page of components.
use mateu::prelude::*;

#[ui("/gallery-list")]
#[derive(Default)]
pub struct GalleryList {}

impl Page for GalleryList {
    fn component(&self) -> Option<Component> {
        Some(VirtualList::new(parts![Text::new("Sunflowers"), Text::new("Water Lilies")])
            .total_elements(2).style("height: 12rem;").into())
    }
}
