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
}

impl GlobalSearch for GlobalSearchDemoApp {
    async fn global_search(&self, text: &str, _: &RequestContext) -> Result<Vec<SearchHit>, ActionError> {
        let records = [
            ("Acme Corp", "Customer since 2019", "/customers", "Customers"),
            ("Globex", "Customer since 2022", "/customers", "Customers"),
            ("Order 1042", "Acme Corp — 3 items", "/orders", "Orders"),
            ("Order 1043", "Globex — 1 item", "/orders", "Orders"),
        ];
        let text = text.to_lowercase();
        Ok(records.into_iter().filter(|(label, description, ..)| format!("{label} {description}").to_lowercase().contains(&text))
            .map(|(label, description, route, category)| SearchHit {
                description: Some(description.into()), category: Some(category.into()), ..SearchHit::new(label, route)
            }).collect())
    }
}
