// The toolbar action opens a dialog with its own close button.
use mateu::prelude::*;

#[ui("/artwork-details", title = "Collection")]
#[derive(Default)]
pub struct ArtworkDetails {}

#[actions]
impl ArtworkDetails {
    #[toolbar("Show details")]
    fn show_details(&self) -> Dialog {
        Dialog::new("The Starry Night", Text::new("Vincent van Gogh, June 1889."))
            .close_button_on_header(true)
    }
}
