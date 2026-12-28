// The mount declares two menu entries for the museum.
use mateu::prelude::*;

#[ui("/museum-app", app = "City Museum")]
#[derive(Default)]
pub struct MuseumApp {}

#[actions]
impl MuseumApp {
    #[menu_item("Collection", view = Collection)]
    fn collection(&self) {}

    #[menu_item("Visitors", view = Visitors)]
    fn visitors(&self) {}
}

#[ui("/collection")]
pub struct Collection {
    artwork: String,
}

impl Default for Collection {
    fn default() -> Self {
        Self { artwork: "Sunflowers".into() }
    }
}

#[ui("/visitors")]
pub struct Visitors {
    count: i64,
}

impl Default for Visitors {
    fn default() -> Self {
        Self { count: 42 }
    }
}
