// Dispatch Sync and the two Export menu items from the header.
use mateu::prelude::*;

#[ui("/welcome", title = "Header actions", read_only)]
pub struct Welcome { hint: String }

impl Default for Welcome {
    fn default() -> Self {
        Self { hint: "Use Sync and the Export menu on the app header above.".into() }
    }
}

#[ui("/header-actions", app("Header actions demo"))]
#[derive(Default)]
pub struct HeaderActionsDemoApp {}

#[actions]
impl HeaderActionsDemoApp {
    #[menu_item("Welcome", view = Welcome)]
    fn welcome(&self) {}
    #[action]
    fn sync_now(&self) -> Message { Message::success("Synced with the server") }
    #[action]
    fn export_pdf(&self) -> Message { Message::new("Exported as PDF") }
    #[action]
    fn export_csv(&self) -> Message { Message::new("Exported as CSV") }
}

impl AppPage for HeaderActionsDemoApp {
    fn header_actions(&self) -> Vec<wire::AppHeaderActionDto> {
        use wire::AppHeaderActionDto as Item;
        vec![
            Item::new().action_id("syncNow").label("Sync").icon("vaadin:refresh"),
            Item::new().label("Export").icon("vaadin:download").children(vec![
                Item::new().action_id("exportPdf").label("As PDF"),
                Item::new().action_id("exportCsv").label("As CSV"),
            ]),
        ]
    }
}
