// The page uses all available width.
use mateu::prelude::*;

#[ui("/full-width", title = "Full width", page_width = "fullWidth")]
pub struct FullWidthPage {
    name: String,
}

impl Default for FullWidthPage {
    fn default() -> Self {
        Self { name: "Ada Lovelace".into() }
    }
}
