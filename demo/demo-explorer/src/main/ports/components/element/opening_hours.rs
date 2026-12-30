// A standard HTML tag displays plain text.
use mateu::prelude::*;

#[ui("/opening-hours")]
#[derive(Default)]
pub struct OpeningHours {}

impl Page for OpeningHours {
    fn component(&self) -> Option<Component> {
        Some(Element::new("strong").content("Open until 18:00").into())
    }
}
