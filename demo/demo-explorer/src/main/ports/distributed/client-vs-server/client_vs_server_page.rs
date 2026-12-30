// Load the same remote views in the browser.
use mateu::prelude::*;

#[ui("/client-vs-server", title = "Client resolution")]
#[derive(Default)]
pub struct ClientVsServer;

impl Page for ClientVsServer {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/mf-fast")
                .route("").consumed_route("_empty"),
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/mf-fast")
                .route("").consumed_route("_empty"),
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/mf-slow")
                .route("").consumed_route("_empty"),
            wire::MicroFrontendDto::new().base_url("http://127.0.0.1:59999/remote-down")
                .route("").consumed_route("_empty"),
        ]).spacing(true).into())
    }
}
