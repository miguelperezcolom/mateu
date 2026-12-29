// Embed the sales report from the Python service.
use mateu::prelude::*;

#[ui("/cross-backend", title = "Sales reports")]
#[derive(Default)]
pub struct CrossBackend;

impl Page for CrossBackend {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            wire::MicroFrontendDto::new().base_url("http://localhost:8644")
                .route("/reports/sales").consumed_route(""),
        ]).spacing(true).into())
    }
}
