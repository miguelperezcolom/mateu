// Render an explicit missing-room page with a way back.
use mateu::prelude::*;
#[ui("/not-found")]
#[derive(Default)]
pub struct MissingPagePreview;

impl Page for MissingPagePreview {
    fn component(&self) -> Option<Component> {
        Some(wire::NotFoundDto::new().title("Room not found").message("No such room.")
            .back_label("Rooms").back_route("/x/behaviour/row-route").into())
    }
}
