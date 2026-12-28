// The embedded form keeps its own guest field.
use mateu::prelude::*;

#[model]
#[derive(Clone, Default)]
struct Guest {
    name: String,
}

#[ui("/gallery-host")]
#[derive(Default)]
pub struct GalleryHost {}

impl Page for GalleryHost {
    fn component(&self) -> Option<Component> {
        Some(Component::view(Guest { name: "Ada".into() }))
    }
}
