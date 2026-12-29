// Open the federated console on the Explorer host.
use mateu::prelude::*;

#[ui("/remote-menu")]
#[derive(Default)]
pub struct RemoteMenuLinks;

impl Page for RemoteMenuLinks {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            Anchor::new("Open the federated console — /fed ↗", "/fed").target("_blank"),
            Text::new("Deep links into remote screens (the URL stays on this shell)"),
            Anchor::new("/fed/inventory/stock (Java remote) ↗", "/fed/inventory/stock").target("_blank"),
            Anchor::new("/fed/orders/order/o-2 (YAML remote, with a path param) ↗", "/fed/orders/order/o-2").target("_blank"),
            Anchor::new("/fed/help/faq (static bundle) ↗", "/fed/help/faq").target("_blank"),
        ]).spacing(true).into())
    }
}
