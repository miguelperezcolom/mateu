// Open the federated console on the Explorer host.
use mateu::prelude::*;

#[ui("/route-collisions")]
#[derive(Default)]
pub struct RouteCollisions;

impl Page for RouteCollisions {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            Text::new("Open the console with the browser's developer tools open, and look for the warning about the route 'about'."),
            Anchor::new("Open the federated console — /fed ↗", "/fed").target("_blank"),
        ]).spacing(true).into())
    }
}
