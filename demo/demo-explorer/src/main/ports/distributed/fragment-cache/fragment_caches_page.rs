// Load the same remote views in the browser.
use mateu::prelude::*;

#[ui("/fragment-cache", title = "Cache policies")]
#[derive(Default)]
pub struct FragmentCaches;

impl Page for FragmentCaches {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/mf-uncached")
                .route("").consumed_route("_empty"),
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/mf-cached-user")
                .route("").consumed_route("_empty"),
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/mf-cached-shared")
                .route("").consumed_route("_empty"),
        ]).spacing(true).into())
    }
}
