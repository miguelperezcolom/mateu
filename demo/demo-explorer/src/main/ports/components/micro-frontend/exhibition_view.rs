// A relative route loads another page from this Explorer.
use mateu::prelude::*;

#[ui("/exhibition-view")]
#[derive(Default)]
pub struct ExhibitionView {}

impl Page for ExhibitionView {
    fn component(&self) -> Option<Component> {
        Some(wire::MicroFrontendDto::new()
            .base_url("").route("/x/components/micro-frontend/exhibition").into())
    }
}
