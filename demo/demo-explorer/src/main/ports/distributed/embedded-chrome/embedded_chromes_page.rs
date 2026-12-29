// Load the same remote views in the browser.
use mateu::prelude::*;

#[ui("/embedded-chrome", title = "Page headers")]
#[derive(Default)]
pub struct EmbeddedChromes;

impl Page for EmbeddedChromes {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/mf-page")
                .route("").consumed_route("_empty").chrome("NONE"),
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/mf-page")
                .route("").consumed_route("_empty").chrome("COMPACT"),
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/mf-page")
                .route("").consumed_route("_empty").chrome("PAGE"),
        ]).spacing(true).into())
    }
}
