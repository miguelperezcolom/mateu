// Load the same remote views in the browser.
use mateu::prelude::*;

#[ui("/identity-across-remotes", title = "Identity echo")]
#[derive(Default)]
pub struct IdentityAcrossRemotes;

impl Page for IdentityAcrossRemotes {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/id-forward")
                .route("").consumed_route("_empty"),
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/id-none")
                .route("").consumed_route("_empty"),
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/id-custom")
                .route("").consumed_route("_empty"),
        ]).spacing(true).into())
    }
}
