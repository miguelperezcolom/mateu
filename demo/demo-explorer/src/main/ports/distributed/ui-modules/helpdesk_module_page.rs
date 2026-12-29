// Embed the helpdesk module mounted by the Java service.
use mateu::prelude::*;

#[ui("/ui-modules", title = "Helpdesk module")]
#[derive(Default)]
pub struct HelpdeskModule;

impl Page for HelpdeskModule {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/helpdesk")
                .route("").consumed_route("_empty"),
        ]).spacing(true).into())
    }
}
