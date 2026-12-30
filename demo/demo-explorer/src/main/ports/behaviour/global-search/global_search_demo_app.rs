// Search for a customer or an order from the app palette.
use mateu::prelude::*;

#[ui("/customers", title = "Customers", read_only)]
pub struct Customers { hint: String }
impl Default for Customers {
    fn default() -> Self { Self { hint: "Press Ctrl+K (⌘K on a Mac) and type 'acme' or 'order'.".into() } }
}

#[ui("/orders", title = "Orders", read_only)]
pub struct Orders { hint: String }
impl Default for Orders {
    fn default() -> Self { Self { hint: "You arrived here from the palette (or the menu).".into() } }
}

#[ui("/global-search", app("Global search demo"))]
#[derive(Default)]
pub struct GlobalSearchDemoApp;

impl AppPage for GlobalSearchDemoApp {
    fn shell(&self) -> Option<AppShell> {
        Some(AppShell {
            menu: vec![MenuEntry::new("Customers", "/customers"), MenuEntry::new("Orders", "/orders")],
            wire: wire::AppDto::new().title("Global search demo"),
            ..AppShell::default()
        })
    }
    fn has_global_search(&self) -> bool { true }
}
