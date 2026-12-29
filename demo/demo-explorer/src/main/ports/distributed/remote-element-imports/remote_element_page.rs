// Load the inventory page that imports its own custom element.
use mateu::prelude::*;

#[ui("/remote-element-imports", title = "Remote element")]
#[derive(Default)]
pub struct RemoteElement;

impl Page for RemoteElement {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/inventory")
                .route("/element").consumed_route(""),
        ]).spacing(true).into())
    }
}
