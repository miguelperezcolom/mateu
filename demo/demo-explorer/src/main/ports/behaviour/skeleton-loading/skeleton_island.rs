// Load the Explorer demo from the same origin.
use mateu::prelude::*;
#[ui("/skeleton-loading")]
#[derive(Default)]
pub struct SkeletonIsland {}

impl Page for SkeletonIsland {
    fn component(&self) -> Option<Component> {
        Some(wire::MicroFrontendDto::new()
            .base_url("").route("/x/behaviour/skeleton-loading/slow").into())
    }
}
