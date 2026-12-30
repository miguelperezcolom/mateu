// Offer a light or dark theme on the app header.
use mateu::prelude::*;

#[ui("/sample", title = "Dark or light", read_only)]
pub struct Sample { name: String, role: String }

impl Default for Sample {
    fn default() -> Self {
        Self { name: "Ada Lovelace".into(), role: "Analyst".into() }
    }
}

#[ui("/theme-toggle", app("Theme toggle demo", theme_toggle = true))]
#[derive(Default)]
pub struct ThemeDemoApp {}

#[actions]
impl ThemeDemoApp {
    #[menu_item("Sample", view = Sample)]
    fn sample(&self) {}
}
