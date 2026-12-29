// Open the same route under two mounts.
use mateu::prelude::*;

#[ui("/several-mounts", title = "Welcome screens")]
#[derive(Default)]
pub struct SeveralMounts;

impl Page for SeveralMounts {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            wire::MicroFrontendDto::new().base_url("/yaml-mount")
                .route("/welcome").consumed_route(""),
            wire::MicroFrontendDto::new().base_url("/fed")
                .route("/welcome").consumed_route(""),
        ]).spacing(true).into())
    }
}
