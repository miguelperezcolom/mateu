// Open the federated console on the Explorer host.
use mateu::prelude::*;

#[ui("/static-remote")]
#[derive(Default)]
pub struct StaticRemote;

impl Page for StaticRemote {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            Text::new("In the console, open Help Center: the browser reads the bundle's manifest.json and answers every load of the section from it — no request reaches any server but the file host."),
            Anchor::new("/fed/help/faq ↗", "/fed/help/faq").target("_blank"),
            Anchor::new("/fed/help/contact ↗", "/fed/help/contact").target("_blank"),
        ]).spacing(true).into())
    }
}
