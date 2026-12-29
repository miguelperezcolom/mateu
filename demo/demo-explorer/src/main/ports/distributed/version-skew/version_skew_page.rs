// Keep the stock page open while the inventory service restarts.
use mateu::prelude::*;

#[ui("/version-skew", title = "Stock monitor")]
#[derive(Default)]
pub struct VersionSkew;

impl Page for VersionSkew {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            wire::MicroFrontendDto::new().base_url("http://localhost:8641/inventory")
                .route("/stock").consumed_route(""),
        ]).spacing(true).into())
    }
}
