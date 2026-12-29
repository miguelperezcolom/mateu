// Open the Help Center on the local file server.
use mateu::prelude::*;

#[ui("/static-bundle")]
#[derive(Default)]
pub struct StaticBundle;

impl Page for StaticBundle {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            Text::new("Served by a 40-line Node file server standing in for a CDN — no Mateu, no Java behind it."),
            Anchor::new("Open the bundle ↗", "http://localhost:8643/").target("_blank"),
            Anchor::new("Deep link: /contact ↗", "http://localhost:8643/contact").target("_blank"),
            Anchor::new("Its manifest.json ↗", "http://localhost:8643/manifest.json").target("_blank"),
        ]).spacing(true).into())
    }
}
