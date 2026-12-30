// The toolbar action opens a drawer.
use mateu::prelude::*;

#[ui("/artwork-drawer", title = "Collection")]
#[derive(Default)]
pub struct ArtworkDrawer {}

#[actions]
impl ArtworkDrawer {
    #[toolbar("Show details")]
    fn show_details(&self) -> Drawer {
        Drawer::new("The Starry Night", Text::new("Vincent van Gogh, June 1889."))
    }
}
