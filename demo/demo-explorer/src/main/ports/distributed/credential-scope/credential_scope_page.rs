// Show the public echo outside the federated menu.
use mateu::prelude::*;

#[ui("/credential-scope", title = "Public echo")]
#[derive(Default)]
pub struct CredentialScope;

impl Page for CredentialScope {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/id-none")
                .route("").consumed_route("_empty"),
        ]).spacing(true).into())
    }
}
