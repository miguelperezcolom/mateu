// Load the Explorer demo from the same origin.
use mateu::prelude::*;
#[ui("/session-expiry")]
#[derive(Default)]
pub struct SessionExpiryIsland {}

impl Page for SessionExpiryIsland {
    fn component(&self) -> Option<Component> {
        Some(wire::MicroFrontendDto::new()
            .base_url("/apps/session-expiry").route("").consumed_route("_empty").into())
    }
}
